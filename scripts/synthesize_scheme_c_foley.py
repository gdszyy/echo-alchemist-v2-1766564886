#!/usr/bin/env python3
"""
scripts/synthesize_scheme_c_foley.py
Ver 16.2 Tier 2 — Offline Physical-Modeling Foley Synthesizer for Dark Alchemy Scheme C.

Generates 18 x 2 = 36 deterministic, lightweight (22050 Hz, 16-bit mono PCM .wav)
Foley samples in assets/audio/sfx/, locked to D Harmonic Minor / D Pentatonic
(D2 = 73.42 Hz, D4 = 293.66 Hz, D5 = 587.33 Hz).

After generating, run:
  node scripts/sync_audio_manifest.mjs
  node scripts/sync_audio_manifest.mjs --check
"""

import math
import os
import random
import struct
import wave
from pathlib import Path

SR = 22050
TWO_PI = 2.0 * math.pi

# Musical pitch table aligned with src/audio.js (D4..F#6)
D2 = 73.42
D3 = 146.83
D4 = 293.66
E4 = 329.63
F4 = 349.23
FS4 = 369.99
G4 = 392.00
A4 = 440.00
BB4 = 466.16
D5 = 587.33
E5 = 659.25
F5 = 698.46
FS5 = 739.99
A5 = 880.00
D6 = 1174.66
E6 = 1318.51
FS6 = 1479.98


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def new_buf(dur_sec):
    return [0.0] * max(64, int(round(dur_sec * SR)))


def mix_into(dst, src, delay_sec=0.0, gain=1.0):
    off = max(0, int(round(delay_sec * SR)))
    limit = min(len(dst) - off, len(src))
    for i in range(limit):
        dst[off + i] += src[i] * gain


def synth_sine_sweep(dur, f0, f1, amp=0.5, exp_curve=True, phase0=0.0, decay_tau=None):
    n = max(16, int(round(dur * SR)))
    out = [0.0] * n
    ph = phase0
    tau = decay_tau if decay_tau else dur * 0.42
    atk_n = max(4, int(0.0025 * SR))
    for i in range(n):
        u = i / max(1, n - 1)
        if exp_curve and f0 > 0 and f1 > 0:
            freq = f0 * ((f1 / f0) ** u)
        else:
            freq = f0 + (f1 - f0) * u
        ph += TWO_PI * freq / SR
        atk = (i / atk_n) if i < atk_n else 1.0
        env = atk * math.exp(-(i / SR) / max(0.005, tau))
        out[i] = math.sin(ph) * amp * env
    return out


def synth_modal(dur, partials, amp=0.5, atk_sec=0.002):
    """Modal synthesis: list of (freq_hz, rel_amp, decay_tau_sec)."""
    n = max(32, int(round(dur * SR)))
    out = [0.0] * n
    atk_n = max(2, int(atk_sec * SR))
    phases = [i * 0.37 for i in range(len(partials))]
    inc = [TWO_PI * p[0] / SR for p in partials]
    taus = [max(0.004, p[2]) for p in partials]
    amps = [p[1] * amp for p in partials]
    # Precompute per-partial exponential decay multiplier per sample
    decays = [math.exp(-1.0 / (t * SR)) for t in taus]
    cur_env = list(amps)
    cur_ph = list(phases)
    k_count = len(partials)
    for i in range(n):
        atk = (i / atk_n) if i < atk_n else 1.0
        s = 0.0
        for k in range(k_count):
            s += math.sin(cur_ph[k]) * cur_env[k]
            cur_ph[k] += inc[k]
            cur_env[k] *= decays[k]
        out[i] = s * atk
    return out


def synth_biquad_noise(dur, rng, f0=1200.0, f1=1200.0, q=1.5, kind='bp', amp=0.4, atk_sec=0.004, dec_tau=None):
    n = max(32, int(round(dur * SR)))
    out = [0.0] * n
    tau = dec_tau if dec_tau else dur * 0.48
    atk_n = max(3, int(atk_sec * SR))
    x1 = x2 = y1 = y2 = 0.0
    for i in range(n):
        u = i / max(1, n - 1)
        freq = f0 * ((f1 / f0) ** u) if (f0 > 0 and f1 > 0 and f0 != f1) else f0
        freq = clamp(freq, 40.0, SR * 0.45)
        w0 = TWO_PI * freq / SR
        cw = math.cos(w0)
        sw = math.sin(w0)
        alpha = sw / (2.0 * max(0.3, q))
        a0 = 1.0 + alpha
        if kind == 'lp':
            b0 = (1.0 - cw) * 0.5 / a0
            b1 = (1.0 - cw) / a0
            b2 = b0
        elif kind == 'hp':
            b0 = (1.0 + cw) * 0.5 / a0
            b1 = -(1.0 + cw) / a0
            b2 = b0
        else:  # 'bp'
            b0 = alpha / a0
            b1 = 0.0
            b2 = -alpha / a0
        a1 = (-2.0 * cw) / a0
        a2 = (1.0 - alpha) / a0

        x0 = rng.uniform(-1.0, 1.0)
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, x0
        y2, y1 = y1, y0

        atk = (i / atk_n) if i < atk_n else 1.0
        env = atk * math.exp(-(i / SR) / max(0.005, tau))
        out[i] = y0 * amp * env
    return out


def synth_bell_chord(dur, notes_hz, amp=0.35, stagger_sec=0.035):
    buf = new_buf(dur)
    for idx, f in enumerate(notes_hz):
        sub_dur = max(0.12, dur - idx * stagger_sec)
        tone = synth_modal(sub_dur, [
            (f, 0.58, sub_dur * 0.46),
            (f * 2.0, 0.25, sub_dur * 0.28),
            (f * 3.01, 0.10, sub_dur * 0.16),
            (f * 4.18, 0.04, 0.045),
        ], amp=amp / max(1.0, len(notes_hz) ** 0.55), atk_sec=0.003)
        mix_into(buf, tone, delay_sec=idx * stagger_sec)
    return buf


def finish_and_write_wav(path, samples, tail_fade_sec=0.015):
    n = len(samples)
    # 1) Remove DC offset
    mean = sum(samples) / max(1, n)
    s = [v - mean for v in samples]

    # 2) Anti-click micro fades at both ends
    in_n = min(n // 8, max(8, int(0.0025 * SR)))
    for i in range(in_n):
        s[i] *= i / in_n
    out_n = min(n // 3, max(16, int(tail_fade_sec * SR)))
    for i in range(out_n):
        idx = n - 1 - i
        s[idx] *= i / out_n

    # 3) Soft saturate mildly & peak normalize to -1.5 dBFS (~0.84)
    saturated = [math.tanh(v * 1.15) for v in s]
    peak = max((abs(v) for v in saturated), default=1e-6)
    scale = 0.84 / max(peak, 1e-6)

    os.makedirs(os.path.dirname(path), exist_ok=True)
    pcm = bytearray(n * 2)
    for i, v in enumerate(saturated):
        val = int(round(clamp(v * scale, -1.0, 1.0) * 32767.0))
        struct.pack_into('<h', pcm, i * 2, val)

    with wave.open(str(path), 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm)
    return os.path.getsize(path)


# ─────────────────────────────────────────────────────────────
#  18 Dark Alchemy Foley Slot Generators (variant 0 or 1)
# ─────────────────────────────────────────────────────────────

def gen_gacha_shaker_clink(v, rng):
    buf = new_buf(0.24)
    p = 1.0 + (v * 0.07) + rng.uniform(-0.02, 0.02)
    # Two rapid borosilicate glass-on-brass clinks
    for idx, t0 in enumerate([0.0, 0.048 + v * 0.014]):
        f = D6 * p * (1.0 + idx * 0.12)
        mix_into(buf, synth_modal(0.14, [
            (f, 0.55, 0.042),
            (f * 1.78, 0.30, 0.022),
            (f * 2.94, 0.18, 0.011),
            (265.0 * p, 0.24, 0.048),  # brass bowl cavity
        ], amp=0.55 - idx * 0.14, atk_sec=0.0012), delay_sec=t0)
        mix_into(buf, synth_biquad_noise(0.028, rng, 3400, 1900, q=3.0, amp=0.22, dec_tau=0.010), delay_sec=t0)
    return buf


def gen_gacha_gate_open(v, rng):
    buf = new_buf(0.42)
    p = 1.0 + (v * 0.04)
    mix_into(buf, synth_sine_sweep(0.20, 142 * p, 58, amp=0.62, decay_tau=0.075), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.24, rng, 560, 2150, q=2.4, amp=0.38, atk_sec=0.01, dec_tau=0.11), delay_sec=0.015)
    # Brass sluice latch metallic double click + D5/A5 lock chime
    mix_into(buf, synth_modal(0.16, [(780 * p, 0.5, 0.032), (1680 * p, 0.35, 0.018)], amp=0.38, atk_sec=0.001), delay_sec=0.08)
    mix_into(buf, synth_bell_chord(0.28, [D5, A5], amp=0.32, stagger_sec=0.035), delay_sec=0.11)
    return buf


def gen_gacha_wheel_open(v, rng):
    buf = new_buf(0.26)
    p = 1.0 + v * 0.05
    mix_into(buf, synth_biquad_noise(0.03, rng, 2600, 1400, q=3.2, amp=0.32, dec_tau=0.010), delay_sec=0.0)
    mix_into(buf, synth_modal(0.08, [(640 * p, 0.5, 0.024), (1920 * p, 0.25, 0.014)], amp=0.40, atk_sec=0.001), delay_sec=0.0)
    mix_into(buf, synth_bell_chord(0.22, [D5, FS5], amp=0.44, stagger_sec=0.025), delay_sec=0.018)
    return buf


def gen_gacha_wheel_locked(v, rng):
    buf = new_buf(0.32)
    p = 1.0 - v * 0.04
    mix_into(buf, synth_sine_sweep(0.18, 128 * p, 44, amp=0.72, decay_tau=0.065), delay_sec=0.0)
    mix_into(buf, synth_modal(0.24, [
        (195 * p, 0.5, 0.055),
        (430 * p, 0.35, 0.040),
        (815 * p, 0.24, 0.026),
        (1460 * p, 0.14, 0.015),
    ], amp=0.52, atk_sec=0.0015), delay_sec=0.004)
    mix_into(buf, synth_biquad_noise(0.09, rng, 720, 260, q=1.8, amp=0.34, dec_tau=0.035), delay_sec=0.0)
    return buf


def gen_gacha_rare_slowmo(v, rng):
    buf = new_buf(0.72)
    mix_into(buf, synth_sine_sweep(0.58, 158 + v * 12, 42, amp=0.62, decay_tau=0.25), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.45, rng, 480, 2600, q=2.2, amp=0.28, atk_sec=0.06, dec_tau=0.22), delay_sec=0.02)
    notes = [D4, A4, D5, FS5] if v == 0 else [D4, FS4, A4, D5, E5]
    mix_into(buf, synth_bell_chord(0.64, notes, amp=0.44, stagger_sec=0.052), delay_sec=0.04)
    return buf


def gen_gacha_golden_reveal(v, rng):
    buf = new_buf(0.82)
    mix_into(buf, synth_sine_sweep(0.48, D3, D2, amp=0.56, decay_tau=0.22), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.32, rng, 1800, 4200, q=1.8, amp=0.22, atk_sec=0.03, dec_tau=0.14), delay_sec=0.02)
    notes = [D5, FS5, A5, D6] if v == 0 else [D5, E5, A5, FS6]
    mix_into(buf, synth_bell_chord(0.76, notes, amp=0.54, stagger_sec=0.048), delay_sec=0.02)
    return buf


def gen_forge_peg_hit(v, rng):
    buf = new_buf(0.18)
    f = (D6 if v == 0 else E6) * rng.uniform(0.97, 1.03)
    mix_into(buf, synth_modal(0.16, [
        (f, 0.56, 0.048),
        (f * 2.0, 0.24, 0.024),
        (f * 2.74, 0.16, 0.014),
        (f * 0.5, 0.22, 0.055),
    ], amp=0.58, atk_sec=0.001), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.018, rng, 2400, 1400, q=2.6, amp=0.22, dec_tau=0.007), delay_sec=0.0)
    return buf


def gen_forge_orb_showcase(v, rng):
    buf = new_buf(0.50)
    mix_into(buf, synth_sine_sweep(0.36, 132, 56, amp=0.45, decay_tau=0.18), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.34, rng, 520, 2200, q=2.4, amp=0.30, atk_sec=0.04, dec_tau=0.16), delay_sec=0.0)
    notes = [D5, A5] if v == 0 else [A4, FS5, A5]
    mix_into(buf, synth_bell_chord(0.44, notes, amp=0.48, stagger_sec=0.06), delay_sec=0.04)
    return buf


def gen_forge_evolve_burst(v, rng):
    buf = new_buf(0.74)
    mix_into(buf, synth_sine_sweep(0.45, 146.83, 39.0, amp=0.68, decay_tau=0.19), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.38, rng, 1500, 320, q=1.4, amp=0.38, atk_sec=0.006, dec_tau=0.17), delay_sec=0.0)
    notes = [D5, FS5, A5, D6, E6] if v == 0 else [D5, A5, D6, FS6]
    mix_into(buf, synth_bell_chord(0.68, notes, amp=0.52, stagger_sec=0.050), delay_sec=0.025)
    return buf


def gen_refine_quench_ok(v, rng):
    buf = new_buf(0.84)
    # 1) Red-hot iron dunked into oil steam hiss + micro bubbles
    mix_into(buf, synth_biquad_noise(0.46, rng, 3600, 740, q=1.5, amp=0.44, atk_sec=0.006, dec_tau=0.20), delay_sec=0.0)
    for b in range(5):
        bt = 0.04 + b * 0.042 + rng.uniform(0.0, 0.015)
        mix_into(buf, synth_sine_sweep(0.065, 380 + b * 75, 720 + b * 90, amp=0.18, decay_tau=0.022), delay_sec=bt)
    # 2) Heavy anvil plunge thump
    mix_into(buf, synth_sine_sweep(0.32, D3, D2, amp=0.52, decay_tau=0.14), delay_sec=0.0)
    # 3) Dark-bronze sanctuary chord resolution (D4-F4-A4-D5)
    chord = [D4, F4, A4, D5] if v == 0 else [F4, A4, D5, F5]
    mix_into(buf, synth_bell_chord(0.76, chord, amp=0.50, stagger_sec=0.052), delay_sec=0.045)
    return buf


def gen_refine_crack(v, rng):
    buf = new_buf(0.46)
    # Sharp obsidian / ceramic multi-crack transients + D-minor lament drop
    mix_into(buf, synth_sine_sweep(0.28, 128, 36, amp=0.62, decay_tau=0.11), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.18, rng, 3400, 1100, q=1.4, kind='hp', amp=0.52, atk_sec=0.001, dec_tau=0.065), delay_sec=0.0)
    for k in range(3):
        t = 0.025 * k + rng.uniform(0.0, 0.012)
        mix_into(buf, synth_modal(0.11, [
            (2100 + k * 680 + v * 220, 0.5, 0.022),
            (3750 + k * 520, 0.35, 0.014),
        ], amp=0.38, atk_sec=0.001), delay_sec=t)
    # Lament minor intervals: Bb4 -> E4 -> D4
    mix_into(buf, synth_bell_chord(0.38, [BB4, E4, D4], amp=0.36, stagger_sec=0.085), delay_sec=0.05)
    return buf


def gen_combat_shoot(v, rng):
    buf = new_buf(0.20)
    p = 1.0 + v * 0.06
    mix_into(buf, synth_sine_sweep(0.14, 152 * p, 48, amp=0.66, decay_tau=0.052), delay_sec=0.0)
    mix_into(buf, synth_modal(0.075, [(560 * p, 0.55, 0.022), (1180 * p, 0.25, 0.012)], amp=0.36, atk_sec=0.001), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.095, rng, 2500, 820, q=1.3, amp=0.30, atk_sec=0.002, dec_tau=0.032), delay_sec=0.0)
    return buf


def gen_combat_hit_pyro(v, rng):
    buf = new_buf(0.30)
    mix_into(buf, synth_sine_sweep(0.15, 112 + v * 8, 42, amp=0.54, decay_tau=0.058), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.26, rng, 1450, 290, q=1.2, amp=0.52, atk_sec=0.004, dec_tau=0.105), delay_sec=0.0)
    # Ember pops
    for c in range(4):
        ct = 0.02 + c * 0.045 + rng.uniform(0.0, 0.02)
        mix_into(buf, synth_biquad_noise(0.025, rng, 2800 + c * 400, 1200, q=3.2, amp=0.22, dec_tau=0.008), delay_sec=ct)
    return buf


def gen_combat_hit_cryo(v, rng):
    buf = new_buf(0.28)
    p = 1.0 + v * 0.05
    mix_into(buf, synth_sine_sweep(0.11, 130, 74, amp=0.40, decay_tau=0.042), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.16, rng, 4200, 2100, q=1.5, kind='hp', amp=0.34, atk_sec=0.0015, dec_tau=0.055), delay_sec=0.0)
    mix_into(buf, synth_modal(0.24, [
        (A5 * p, 0.45, 0.085),
        (D6 * p, 0.38, 0.065),
        (D6 * 1.93 * p, 0.28, 0.035),
        (D6 * 3.11 * p, 0.16, 0.018),
    ], amp=0.52, atk_sec=0.0012), delay_sec=0.0)
    return buf


def gen_combat_hit_lightning(v, rng):
    buf = new_buf(0.26)
    mix_into(buf, synth_sine_sweep(0.12, 135, 44, amp=0.48, decay_tau=0.045), delay_sec=0.0)
    mix_into(buf, synth_sine_sweep(0.13, 1950 + v * 180, 260, amp=0.34, decay_tau=0.045), delay_sec=0.002)
    # Staccato electric crackles
    for z in range(3):
        zt = z * 0.038 + rng.uniform(0.0, 0.01)
        mix_into(buf, synth_biquad_noise(0.065, rng, 4800 - z * 700, 1200, q=2.0, amp=0.44 - z * 0.1, atk_sec=0.001, dec_tau=0.022), delay_sec=zt)
    return buf


def gen_combat_hit_venom(v, rng):
    buf = new_buf(0.30)
    mix_into(buf, synth_sine_sweep(0.15, 320 + v * 25, 135, amp=0.42, decay_tau=0.065), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.24, rng, 2100, 900, q=2.4, amp=0.32, atk_sec=0.004, dec_tau=0.095), delay_sec=0.0)
    for b in range(4):
        bt = 0.025 + b * 0.05 + rng.uniform(0.0, 0.018)
        mix_into(buf, synth_sine_sweep(0.055, 380 + b * 60, 740 + b * 85, amp=0.26, decay_tau=0.018), delay_sec=bt)
    return buf


def gen_combat_explosion(v, rng):
    buf = new_buf(0.66)
    mix_into(buf, synth_sine_sweep(0.46, 98 + v * 6, 28, amp=0.78, decay_tau=0.19), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.56, rng, 1750, 120, q=0.9, kind='lp', amp=0.64, atk_sec=0.002, dec_tau=0.21), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.18, rng, 2600, 900, q=1.5, amp=0.32, atk_sec=0.001, dec_tau=0.06), delay_sec=0.008)
    return buf


def gen_ui_brass_click(v, rng):
    buf = new_buf(0.13)
    p = 1.0 + v * 0.05
    mix_into(buf, synth_modal(0.10, [
        (D5 * p, 0.45, 0.028),
        (A5 * p, 0.30, 0.018),
        (1640 * p, 0.16, 0.010),
    ], amp=0.52, atk_sec=0.001), delay_sec=0.0)
    mix_into(buf, synth_sine_sweep(0.045, 220 * p, 95, amp=0.32, decay_tau=0.015), delay_sec=0.0)
    mix_into(buf, synth_biquad_noise(0.016, rng, 2400, 1500, q=2.5, amp=0.20, dec_tau=0.006), delay_sec=0.0)
    return buf


GENERATORS = [
    ('gacha_shaker_clink', gen_gacha_shaker_clink),
    ('gacha_gate_open', gen_gacha_gate_open),
    ('gacha_wheel_open', gen_gacha_wheel_open),
    ('gacha_wheel_locked', gen_gacha_wheel_locked),
    ('gacha_rare_slowmo', gen_gacha_rare_slowmo),
    ('gacha_golden_reveal', gen_gacha_golden_reveal),
    ('forge_peg_hit', gen_forge_peg_hit),
    ('forge_orb_showcase', gen_forge_orb_showcase),
    ('forge_evolve_burst', gen_forge_evolve_burst),
    ('refine_quench_ok', gen_refine_quench_ok),
    ('refine_crack', gen_refine_crack),
    ('combat_shoot', gen_combat_shoot),
    ('combat_hit_pyro', gen_combat_hit_pyro),
    ('combat_hit_cryo', gen_combat_hit_cryo),
    ('combat_hit_lightning', gen_combat_hit_lightning),
    ('combat_hit_venom', gen_combat_hit_venom),
    ('combat_explosion', gen_combat_explosion),
    ('ui_brass_click', gen_ui_brass_click),
]


def main():
    repo_root = Path(__file__).resolve().parent.parent
    sfx_dir = repo_root / 'assets' / 'audio' / 'sfx'
    sfx_dir.mkdir(parents=True, exist_ok=True)

    total_bytes = 0
    count = 0
    for slot_idx, (slot_id, fn) in enumerate(GENERATORS):
        for variant in range(2):
            rng = random.Random(1000 + slot_idx * 10 + variant)
            samples = fn(variant, rng)
            out_path = sfx_dir / f'{slot_id}_0{variant + 1}.wav'
            sz = finish_and_write_wav(out_path, samples)
            total_bytes += sz
            count += 1
            print(f'  [WAV] {out_path.name:28s} {sz:6d} B ({len(samples) / SR:.2f}s)')

    print(f'\n[synthesize_scheme_c_foley] Generated {count} Foley files in {sfx_dir} '
          f'(total {total_bytes / 1024:.1f} KB, avg {total_bytes / max(1, count) / 1024:.1f} KB/file)')


if __name__ == '__main__':
    main()
