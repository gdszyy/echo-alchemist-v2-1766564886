#!/usr/bin/env python3
"""Measure the captured BGM buses using the E.1–E.4 offline protocol.

The browser capture is responsible for producing the files. This program only
reads audio and writes a metrics JSON plus the human-readable measurement report.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal


ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "scratch" / "bgm_alignment_audio"
METRICS = AUDIO / "metrics.json"
REPORT = ROOT / "docs" / "architecture" / "music_processing" / "bgm_alignment_offline_dsp_report.md"
FFMPEG = Path(r"C:\Users\Administrator\AppData\Local\Python\pythoncore-3.14-64\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v7.1.exe")
FFPROBE = Path(r"D:\tools\ARCTIME_PRO_2.4_WIN64\tools\x64\ffprobe-win64.exe")
RATE = 48000
VERSION = 9
ONSET_METHOD_VERSION = "2k6k-prominent-valley-v3"
SCENES = ("sanctuary", "combat", "boss_calm", "boss_rage")
ROLES = ("bass", "cello", "strings", "pluck", "bell", "brass", "choir", "perc")
BANDS = ((20, 80), (80, 250), (250, 1000), (1000, 4000), (4000, 16000))
BAND_NAMES = ("20-80", "80-250", "250-1000", "1000-4000", "4000-16000")
STEREO_LIMITS = {
    "sanctuary": ((0.37, 0.67), (-6.5, -3.5)),
    "combat": ((0.43, 0.73), (-7.2, -4.2)),
    "boss_calm": ((0.37, 0.67), (-6.6, -3.6)),
    "boss_rage": ((0.50, 0.80), (-8.2, -5.2)),
}
IR_LIMITS = {
    "sanctuary": ((0.95, 1.55), (1.70, 2.20), (1.85, 2.30), (1.60, 2.10), (1.10, 1.60), (0.55, 1.15), (28, 36)),
    "combat": ((0.65, 1.25), (1.30, 1.80), (1.40, 1.90), (1.20, 1.70), (0.85, 1.35), (0.40, 1.00), (20, 28)),
    "boss_calm": ((0.90, 1.50), (1.75, 2.25), (1.80, 2.30), (1.70, 2.20), (1.30, 1.80), (0.75, 1.35), (32, 40)),
    "boss_rage": ((0.55, 1.15), (1.20, 1.70), (1.40, 1.90), (1.10, 1.60), (0.75, 1.25), (0.35, 0.95), (20, 26)),
}
IR_FREQS = (125, 500, 1000, 2000, 4000, 8000)
SHELF_B = (1.53512485958697, -2.69169618940638, 1.19839281085285)
SHELF_A = (1.0, -1.69065929318241, 0.73248077421585)
HP_B = (1.0, -2.0, 1.0)
HP_A = (1.0, -1.99004745483398, 0.99007225036621)


def db10(value):
    return None if value <= 0 or not np.isfinite(value) else float(10 * np.log10(value))


def db20(value):
    return None if value <= 0 or not np.isfinite(value) else float(20 * np.log10(value))


def fingerprint(path):
    st = path.stat()
    return {"path": str(path.relative_to(ROOT)).replace("\\", "/"), "bytes": st.st_size, "mtime_ns": st.st_mtime_ns}


def read_wave(path):
    # One file read per capture, including when replaying on a mounted volume.
    wav = io.BytesIO(path.read_bytes())
    info = sf.info(wav)
    if info.samplerate != RATE or info.channels != 2 or info.subtype != "FLOAT":
        raise ValueError(f"{path.name}: expected 48000 Hz stereo FLOAT, got {info}")
    wav.seek(0)
    data, rate = sf.read(wav, dtype="float64", always_2d=True)
    if rate != RATE or not len(data) or not np.isfinite(data).all():
        raise ValueError(f"{path.name}: empty or non-finite samples")
    if np.any(np.sqrt(np.mean(data * data, axis=0)) <= 1e-8):
        raise ValueError(f"{path.name}: one or both channels are silent")
    return data


def decode_mp3(path):
    probe = subprocess.run(
        [str(FFPROBE), "-v", "error", "-select_streams", "a:0", "-show_entries",
         "stream=codec_name,sample_rate,channels,duration", "-of", "json", str(path)],
        capture_output=True, check=True,
    )
    streams = json.loads(probe.stdout.decode("utf-8"))["streams"]
    if len(streams) != 1 or streams[0].get("channels") != 2:
        raise ValueError(f"{path.name}: source is not stereo")
    decoded = subprocess.run(
        [str(FFMPEG), "-v", "error", "-i", str(path), "-map", "0:a:0", "-f", "f32le",
         "-acodec", "pcm_f32le", "-ar", str(RATE), "-ac", "2", "pipe:1"],
        capture_output=True, check=True,
    )
    samples = np.frombuffer(decoded.stdout, dtype="<f4")
    if samples.size % 2 or not samples.size:
        raise ValueError(f"{path.name}: invalid decoded length")
    data = samples.reshape(-1, 2).astype(np.float64)
    if not np.isfinite(data).all() or np.any(np.sqrt(np.mean(data * data, axis=0)) <= 1e-8):
        raise ValueError(f"{path.name}: decoded audio is silent or non-finite")
    return data, streams[0]


def windows_mean(data, window, hop):
    if len(data) < window:
        return np.array([])
    accum = np.concatenate(([0.0], np.cumsum(data, dtype=np.float64)))
    starts = np.arange(0, len(data) - window + 1, hop)
    return (accum[starts + window] - accum[starts]) / window


def loudness_db(power):
    with np.errstate(divide="ignore", invalid="ignore"):
        return -0.691 + 10 * np.log10(np.maximum(power, 1e-300))


def loudness(data):
    weighted = signal.lfilter(SHELF_B, SHELF_A, data, axis=0)
    weighted = signal.lfilter(HP_B, HP_A, weighted, axis=0)
    energy = np.sum(weighted * weighted, axis=1)
    blocks = windows_mean(energy, int(0.4 * RATE), int(0.1 * RATE))
    absolute = blocks[loudness_db(blocks) >= -70]
    if not len(absolute):
        raise ValueError("no valid 400 ms loudness blocks")
    relative_gate = float(loudness_db(np.mean(absolute)) - 10)
    gated = absolute[loudness_db(absolute) >= relative_gate]
    integrated = float(loudness_db(np.mean(gated)))

    short = windows_mean(energy, 3 * RATE, int(0.1 * RATE))
    short_lufs = loudness_db(short)
    valid_short = short_lufs[short_lufs >= -70]
    if not len(valid_short):
        raise ValueError("no valid three-second loudness windows")
    p10, p50, p90 = np.percentile(valid_short, (10, 50, 90))

    # EBU Tech 3342 uses independent one-second-hop short-term windows and
    # an absolute -70 LUFS plus relative -20 LU distribution gate.
    lra_energy = windows_mean(energy, 3 * RATE, RATE)
    lra_abs = lra_energy[loudness_db(lra_energy) >= -70]
    if not len(lra_abs):
        raise ValueError("no valid LRA windows")
    lra_gate = float(loudness_db(np.mean(lra_abs)) - 20)
    lra_values = loudness_db(lra_abs)
    lra_values = lra_values[lra_values >= lra_gate]
    lra = float(np.percentile(lra_values, 95) - np.percentile(lra_values, 10))
    return {
        "lufs": integrated,
        "lufs_i_blocks": int(len(gated)),
        "lufs_i_relative_gate": relative_gate,
        "short_term": {"min": float(np.min(valid_short)), "p10": float(p10),
                       "p50": float(p50), "p90": float(p90), "max": float(np.max(valid_short)),
                       "valid_windows": int(len(valid_short)), "span": float(p90 - p10)},
        "lra": lra,
        "lra_relative_gate": lra_gate,
        "lra_valid_windows": int(len(lra_values)),
    }


def spectrum(data):
    freq, power = signal.welch(data, fs=RATE, window="hann", nperseg=8192,
                               noverlap=6144, axis=0, detrend=False)
    stereo_power = np.mean(power, axis=1)
    total = np.sum(stereo_power[(freq >= 20) & (freq < 16000)])
    if total <= 0:
        raise ValueError("no power in the 20–16000 Hz analysis range")
    return {name: float(np.sum(stereo_power[(freq >= lo) & (freq < hi)]) / total)
            for name, (lo, hi) in zip(BAND_NAMES, BANDS)}


def correlation(left, right):
    left = left - np.mean(left)
    right = right - np.mean(right)
    denominator = np.sqrt(np.sum(left * left) * np.sum(right * right))
    return None if denominator <= 1e-24 else float(np.sum(left * right) / denominator)


def side_mid(data):
    mid = (data[:, 0] + data[:, 1]) / 2
    side = (data[:, 0] - data[:, 1]) / 2
    mid_power = np.mean(mid * mid)
    if mid_power <= 1e-300:
        return None
    ratio = np.sqrt(np.mean(side * side) / mid_power)
    # A perfectly mono signal has -infinite S/M. Use a documented finite
    # reporting floor so JSON remains standards-compliant and safety can pass.
    return db20(max(ratio, 1e-150))


def stereo(data):
    low_sos = signal.butter(4, 120, btype="lowpass", fs=RATE, output="sos")
    low = signal.sosfilt(low_sos, data, axis=0)
    win = int(0.4 * RATE)
    hop = int(0.1 * RATE)
    left, right = data[:, 0], data[:, 1]
    ml, mr = windows_mean(left, win, hop), windows_mean(right, win, hop)
    ll = np.maximum(0, windows_mean(left * left, win, hop) - ml * ml)
    rr = np.maximum(0, windows_mean(right * right, win, hop) - mr * mr)
    lr = windows_mean(left * right, win, hop) - ml * mr
    denominator = np.sqrt(ll * rr)
    valid = (ll > 1e-7) & (rr > 1e-7) & (denominator > 1e-20)
    corr = np.full(len(ml), np.nan)
    corr[valid] = np.clip(lr[valid] / denominator[valid], -1, 1)
    frames = [{"start_sec": round(i * 0.1, 3), "correlation": float(value) if np.isfinite(value) else None}
              for i, value in enumerate(corr)]
    dangerous = np.isfinite(corr) & (corr < -0.20)
    edges = np.diff(np.r_[False, dangerous, False].astype(int))
    starts, ends = np.flatnonzero(edges == 1), np.flatnonzero(edges == -1)
    runs = [{"start_sec": round(int(start) * 0.1, 3), "end_sec": round(int(end) * 0.1, 3),
             "duration_sec": round((int(end) - int(start)) * 0.1, 3),
             "minimum_correlation": float(np.min(corr[start:end]))}
            for start, end in zip(starts, ends) if end - start >= 2]

    # Welch coherence-based folding loss, with the same FFT and bins as E.1.
    freq, lp = signal.welch(left, RATE, nperseg=8192, noverlap=6144, detrend=False)
    _, rp = signal.welch(right, RATE, nperseg=8192, noverlap=6144, detrend=False)
    _, mp = signal.welch((left + right) / 2, RATE, nperseg=8192, noverlap=6144, detrend=False)
    losses = {}
    for name, (lo, hi) in [("full", (20, 16000)), *zip(BAND_NAMES, BANDS), ("250-4000", (250, 4000))]:
        mask = (freq >= lo) & (freq < hi)
        stereo_power = np.sum((lp[mask] + rp[mask]) / 2)
        mid_power = np.sum(mp[mask])
        losses[name] = db10(stereo_power / max(mid_power, stereo_power * 1e-300)) if stereo_power > 0 else None
    return {"correlation": correlation(left, right), "side_mid_db": side_mid(data),
            "low_correlation": correlation(low[:, 0], low[:, 1]), "low_side_mid_db": side_mid(low),
            "window_seconds": 0.4, "window_hop_seconds": 0.1, "valid_window_count": int(np.sum(valid)),
            "windows": frames, "dangerous_runs": runs, "mono_loss_db": losses}


def transients(data):
    # Exactly the same detector and envelope are used for reference mixes and
    # labelled isolated instruments. A mixed-track event remains a proxy.
    mono = np.mean(data, axis=1)
    freq, times, z = signal.stft(mono, RATE, nperseg=1024, noverlap=784, boundary=None, padded=False)
    magnitude = np.abs(z[(freq >= 2000) & (freq < 6000)])
    flux = np.r_[0.0, np.sum(np.maximum(np.diff(magnitude, axis=1), 0), axis=0)]
    threshold = max(float(np.median(flux) * 1.5), float(np.percentile(flux, 65)))
    peaks, _ = signal.find_peaks(flux, height=threshold, distance=16, prominence=threshold * 0.2)
    ms = int(RATE * 0.001)
    envelope = np.sqrt(np.mean(data[:len(data) // ms * ms].reshape(-1, ms, 2) ** 2, axis=(1, 2)))
    envelope = np.convolve(envelope, np.ones(3) / 3, mode="same")
    events = []
    for peak in peaks:
        center = int(round(times[peak] * 1000))
        start, stop = max(0, center - 35), min(len(envelope), center + 40)
        if stop - start < 20 or center + 150 >= len(envelope):
            continue
        local = envelope[start:stop]
        peak_index = int(np.argmax(local))
        peak_value = local[peak_index]
        rising = local[:peak_index + 1]
        if peak_value <= 1e-6 or not len(rising):
            continue
        baseline_index = int(np.argmin(rising))
        baseline = rising[baseline_index]
        excursion = peak_value - baseline
        if peak_index - baseline_index < 1 or excursion <= max(1e-6, baseline * 0.1):
            continue
        rising = rising[baseline_index:] - baseline
        above10 = np.flatnonzero(rising >= excursion * 0.1)
        above90 = np.flatnonzero(rising >= excursion * 0.9)
        if not len(above10) or not len(above90):
            continue
        onset = start + baseline_index + int(above10[0])
        attack = int(above90[0]) - int(above10[0])
        if onset + 150 >= len(envelope):
            continue
        early = float(np.mean(envelope[onset:onset + 30] ** 2))
        late = float(np.mean(envelope[onset + 50:onset + 150] ** 2))
        punch = db10(early / late) if early > 0 and late > 0 else None
        if punch is not None:
            events.append({"onset_sec": onset / 1000, "attack_ms": attack, "punch_db": punch,
                           "spectral_flux": float(flux[peak])})
    return {"method": "2–6 kHz positive spectral flux; 1 ms RMS envelope relative to local pre-peak baseline",
            "count": len(events), "attack_median_ms": float(np.median([e["attack_ms"] for e in events])) if events else None,
            "punch_median_db": float(np.median([e["punch_db"] for e in events])) if events else None,
            "events": events}


def strict_percussive_transients(data):
    """Provide the longer-tail diagnostic, not the G12 decision input.

    The flux locator and the envelope both use the same 2–6 kHz band.  A
    candidate must rise above its preceding energy and recede relative to a
    later window, each by at least a factor of two in power.  These selection
    rules do not depend on either source's G12 differences or pass limits.
    """
    mono = np.mean(data, axis=1)
    frequency, times, spectrum_data = signal.stft(
        mono, RATE, nperseg=1024, noverlap=784, boundary=None, padded=False
    )
    magnitude = np.abs(spectrum_data[(frequency >= 2000) & (frequency < 6000)])
    flux = np.r_[0.0, np.sum(np.maximum(np.diff(magnitude, axis=1), 0), axis=0)]
    threshold = max(float(np.median(flux) * 1.5), float(np.percentile(flux, 65)))
    peaks, _ = signal.find_peaks(flux, height=threshold, distance=16, prominence=threshold * 0.2)
    bandpass = signal.butter(4, (2000, 6000), btype="bandpass", fs=RATE, output="sos")
    filtered = signal.sosfilt(bandpass, data, axis=0)
    frame = RATE // 1000
    count = len(filtered) // frame
    energy = np.mean(filtered[:count * frame].reshape(count, frame, 2) ** 2, axis=(1, 2))
    energy = np.convolve(energy, np.ones(3) / 3, mode="same")
    envelope = np.sqrt(energy)
    events = []
    for peak in peaks:
        center = round(times[peak] * 1000)
        if center < 50 or center + 220 >= len(envelope):
            continue
        previous = float(np.mean(energy[center - 50:center - 20]))
        early = float(np.mean(energy[center:center + 30]))
        tail = float(np.mean(energy[center + 160:center + 220]))
        if early < 1e-12 or early < 2 * previous or early < 2 * tail:
            continue

        # A 1024-sample window has a 10.7 ms half-width at 48 kHz.  The
        # additional 5 ms allowance is the STFT hop, not an attack target.
        peak_start = center - 5
        local_peak = peak_start + int(np.argmax(envelope[peak_start:center + 36]))
        baseline_start = center - 30
        before_peak = envelope[baseline_start:local_peak + 1]
        if len(before_peak) < 2:
            continue
        baseline_index = baseline_start + int(np.argmin(before_peak))
        baseline = envelope[baseline_index]
        excursion = envelope[local_peak] - baseline
        if excursion <= 1e-6:
            continue
        rise = envelope[baseline_index:local_peak + 1] - baseline
        crosses10 = np.flatnonzero(rise >= 0.1 * excursion)
        crosses90 = np.flatnonzero(rise >= 0.9 * excursion)
        if not len(crosses10) or not len(crosses90):
            continue
        onset = baseline_index + int(crosses10[0])
        point90 = baseline_index + int(crosses90[0])
        if onset < center - 15 or point90 < center - 5:
            continue
        punch_early = float(np.mean(energy[onset:onset + 30]))
        punch_late = float(np.mean(energy[onset + 50:onset + 150]))
        punch = db10(punch_early / punch_late) if punch_late > 0 else None
        if punch is None:
            continue
        events.append({"onset_sec": onset / 1000, "flux_sec": center / 1000,
                       "attack_ms": int(crosses90[0] - crosses10[0]), "punch_db": punch,
                       "spectral_flux": float(flux[peak]),
                       "early_over_previous_db": db10(early / max(previous, 1e-300)),
                       "early_over_tail_db": db10(early / max(tail, 1e-300))})
    return {"method": "2–6 kHz flux and band envelope; ≥3.01 dB early rise and later decay",
            "spectral_candidates": len(peaks), "count": len(events),
            "attack_median_ms": float(np.median([e["attack_ms"] for e in events])) if events else None,
            "punch_median_db": float(np.median([e["punch_db"] for e in events])) if events else None,
            "events": events}


def percussive_transients(data, bpm):
    """Measure a local, continuous 2–6 kHz rise near each flux candidate.

    The closest sufficiently prominent valley and peak must fit inside one
    sixteenth note. Tiny reversals up to 10% of the excursion are tolerated;
    a larger intervening fall does not count as one attack. No later tail
    window selects an onset. This detects an acoustic onset, not an instrument.
    """
    mono = np.mean(data, axis=1)
    frequency, times, spectrum_data = signal.stft(
        mono, RATE, nperseg=1024, noverlap=784, boundary=None, padded=False
    )
    magnitude = np.abs(spectrum_data[(frequency >= 2000) & (frequency < 6000)])
    flux = np.r_[0.0, np.sum(np.maximum(np.diff(magnitude, axis=1), 0), axis=0)]
    threshold = max(float(np.median(flux) * 1.5), float(np.percentile(flux, 65)))
    flux_peaks, _ = signal.find_peaks(flux, height=threshold, distance=16, prominence=threshold * 0.2)
    bandpass = signal.butter(4, (2000, 6000), btype="bandpass", fs=RATE, output="sos")
    filtered = signal.sosfilt(bandpass, data, axis=0)
    frame = RATE // 1000
    count = len(filtered) // frame
    energy = np.mean(filtered[:count * frame].reshape(count, frame, 2) ** 2, axis=(1, 2))
    energy = np.convolve(energy, np.ones(3) / 3, mode="same")
    envelope = np.sqrt(energy)
    envelope_peaks = signal.find_peaks(envelope)[0]
    envelope_valleys, valley_properties = signal.find_peaks(-envelope, prominence=0)
    valley_prominences = valley_properties["prominences"]
    slot_ms = round(15000 / bpm)
    previous_center = -1000
    events = []
    for flux_peak in flux_peaks:
        center = round(times[flux_peak] * 1000)
        if center < 50 or center + 150 >= len(envelope):
            previous_center = center
            continue
        # The 11 ms allowance is the 1024-sample STFT window's half-width.
        first, last = center - 11, center + 26
        local_maximum = float(np.max(envelope[first:last]))
        start = np.searchsorted(envelope_peaks, first)
        end = np.searchsorted(envelope_peaks, last)
        candidates = envelope_peaks[start:end]
        # Ignore incidental micro-peaks. Choose the earliest local peak near
        # the flux event that reaches 90% of this fixed local window's maximum.
        candidates = candidates[envelope[candidates] >= local_maximum * 0.9]
        if not len(candidates):
            previous_center = center
            continue
        local_peak = int(candidates[0])
        lower = max(0, center - slot_ms, previous_center + 11)
        previous_center = center
        if local_peak <= lower + 1:
            continue
        start = np.searchsorted(envelope_valleys, lower)
        end = np.searchsorted(envelope_valleys, local_peak)
        valleys = envelope_valleys[start:end]
        prominences = valley_prominences[start:end]
        # A valley must be a meaningful local turn, not a small noise ripple
        # on an ongoing rise. Its energy must be at least 3.01 dB below the
        # peak. Near silence is also a meaningful baseline: its tiny left
        # prominence reflects a quiet preceding tail, not an ongoing rise.
        # The 10% amplitude floor is the same level used for the onset crossing.
        prominent = prominences >= 0.1 * envelope[local_peak]
        near_silence = envelope[valleys] <= 0.1 * envelope[local_peak]
        valid = (energy[valleys] * 2 <= energy[local_peak]) & (prominent | near_silence)
        valleys = valleys[valid]
        if not len(valleys):
            continue
        baseline_index = int(valleys[-1])
        rise = envelope[baseline_index:local_peak + 1] - envelope[baseline_index]
        excursion = rise[-1]
        if excursion <= 1e-6 or energy[local_peak] < 1e-12 or energy[local_peak] < 2 * energy[baseline_index]:
            continue
        crosses10 = np.flatnonzero(rise >= 0.1 * excursion)
        crosses90 = np.flatnonzero(rise >= 0.9 * excursion)
        if not len(crosses10) or not len(crosses90):
            continue
        rising_segment = rise[crosses10[0]:crosses90[0] + 1]
        backtrack = np.max(np.maximum.accumulate(rising_segment) - rising_segment)
        if backtrack > 0.1 * excursion:
            continue
        onset = baseline_index + int(crosses10[0])
        if onset + 150 >= len(energy):
            continue
        early = float(np.mean(energy[onset:onset + 30]))
        late = float(np.mean(energy[onset + 50:onset + 150]))
        punch = db10(early / late) if early > 0 and late > 0 else None
        if punch is None:
            continue
        events.append({"onset_sec": onset / 1000, "flux_sec": center / 1000,
                       "peak_sec": local_peak / 1000, "baseline_sec": baseline_index / 1000,
                       "attack_ms": int(crosses90[0] - crosses10[0]), "punch_db": punch,
                       "spectral_flux": float(flux[flux_peak]),
                       "rise_backtrack_fraction": float(backtrack / excursion)})
    return {"method": "2–6 kHz flux and continuous band-envelope rise from a prominent local valley",
            "method_version": ONSET_METHOD_VERSION,
            "slot_ms": slot_ms, "spectral_candidates": len(flux_peaks), "count": len(events),
            "attack_median_ms": float(np.median([e["attack_ms"] for e in events])) if events else None,
            "punch_median_db": float(np.median([e["punch_db"] for e in events])) if events else None,
            "events": events}


def effective_decays(data):
    """Screen isolated mixed-music decays; they are not room RT60 estimates."""
    result = {}
    frame = int(0.02 * RATE)
    for frequency in IR_FREQS:
        sos = signal.butter(4, (frequency / math.sqrt(2), frequency * math.sqrt(2)),
                            btype="bandpass", fs=RATE, output="sos")
        filtered = signal.sosfilt(sos, data, axis=0)
        trimmed = filtered[:len(filtered) // frame * frame]
        energy = np.mean(trimmed.reshape(-1, frame, 2) ** 2, axis=(1, 2))
        smooth_energy = np.convolve(energy, np.ones(5) / 5, mode="same")
        level = 10 * np.log10(np.maximum(smooth_energy, 1e-20))
        peaks, _ = signal.find_peaks(level, prominence=5, distance=25)
        candidates = []
        for peak in peaks:
            if level[peak] < -65:
                continue
            end = min(len(level), peak + 150)
            below = np.flatnonzero(level[peak:end] <= level[peak] - 20)
            if not len(below) or below[0] < 10:
                continue
            segment = level[peak:peak + int(below[0]) + 1]
            if np.max(segment - np.minimum.accumulate(segment)) > 2:
                continue
            time = np.arange(len(segment)) * 0.02
            slope, intercept = np.polyfit(time, segment, 1)
            variance = np.sum((segment - np.mean(segment)) ** 2)
            r2 = float(1 - np.sum((segment - (slope * time + intercept)) ** 2) / variance) if variance > 0 else 0
            effective = -60 / slope if slope < 0 else float("inf")
            if r2 >= 0.9 and 0 < effective <= 6:
                candidates.append({"start_sec": float(peak * 0.02), "duration_sec": float(time[-1]),
                                   "span_db": float(segment[0] - segment[-1]),
                                   "effective_decay_sec": float(effective), "r2": r2})
        result[str(frequency)] = {"count": len(candidates),
                                  "median_sec": float(np.median([x["effective_decay_sec"] for x in candidates])) if candidates else None,
                                  "windows": candidates}
    return result


def peak_stats(data):
    rms = float(np.sqrt(np.mean(data * data)))
    sample_peak = float(np.max(np.abs(data)))
    oversampled = signal.resample_poly(data, 4, 1, axis=0)
    true_peak = float(np.max(np.abs(oversampled)))
    return {"rms_dbfs": db20(rms), "sample_peak_dbfs": db20(sample_peak),
            "true_peak_dbtp": db20(true_peak), "clip_samples": int(np.count_nonzero(np.abs(data) >= 1)),
            "crest_db": db20(sample_peak / rms) if rms else None}


def analyze(data, path, scene, position, bpm, source_start, source_info=None, measure_transients=True):
    bar_seconds = 240.0 / bpm
    start = round((source_start + 2 * bar_seconds) * RATE)
    count = round(16 * bar_seconds * RATE)
    if len(data) < start + count:
        raise ValueError(f"{path.name}: shorter than required 16 bars after warmup")
    body = data[start:start + count]
    if np.any(np.sqrt(np.mean(body * body, axis=0)) <= 1e-8):
        raise ValueError(f"{path.name}: one or both channels are silent in the analysis window")
    level = peak_stats(body)
    # P1/P2 are also available as complete captures. P0 is decoded in full,
    # but its substantially longer source is not oversampled here.
    full = peak_stats(data) if position in ("P1", "P2", "P3") else None
    result = {"scene": scene, "position": position, "source": fingerprint(path), "sample_rate": RATE,
              "channels": 2, "input_samples_per_channel": len(data), "window_start_sample": start,
              "window_start_sec": start / RATE, "window_samples_per_channel": len(body),
              "window_duration_sec": len(body) / RATE, "warmup_bars": 2, "analysis_bars": 16,
              "source_info": source_info, **loudness(body), **level,
              "full_capture_true_peak_dbtp": full["true_peak_dbtp"] if full else None,
              "full_capture_clip_samples": full["clip_samples"] if full else None,
              "bands": spectrum(body), "stereo": stereo(body)}
    if measure_transients:
        result["transients"] = transients(body)
        result["percussive_transients"] = percussive_transients(body, bpm)
        result["strict_percussive_transients"] = strict_percussive_transients(body)
    result["effective_decays"] = effective_decays(body)
    return result


def sustained_note_transients(data, expected_notes=24):
    """Measure isolated sustained notes in their known 260 ms onset windows."""
    frames_per_ms = RATE // 1000
    frames = len(data) // frames_per_ms
    envelope = np.sqrt(np.mean(data[:frames * frames_per_ms].reshape(frames, frames_per_ms, 2) ** 2, axis=(1, 2)))
    events = []
    for number in range(expected_notes):
        expected = 80 + number * 480
        window = envelope[expected:expected + 260]
        if len(window) != 260 or np.max(window) <= 1e-8:
            continue
        peak_index = int(np.argmax(window))
        peak = float(window[peak_index])
        attack_window = window[:peak_index + 1]
        above10 = np.flatnonzero(attack_window >= peak * 0.1)
        above90 = np.flatnonzero(attack_window >= peak * 0.9)
        if not len(above10) or not len(above90) or above90[0] < above10[0]:
            continue
        onset = expected + int(above10[0])
        early = float(np.mean(envelope[onset:onset + 30] ** 2))
        late = float(np.mean(envelope[onset + 50:onset + 150] ** 2))
        if early <= 1e-20 or late <= 1e-20:
            continue
        events.append({"note": number + 1, "scheduled_sec": expected / 1000,
                       "onset_sec": onset / 1000, "attack_ms": int(above90[0] - above10[0]),
                       "punch_db": db10(early / late)})
    return {"method": "planned-note broadband 1 ms stereo RMS, 260 ms window, 10%-90% rise",
            "expected_notes": expected_notes, "count": len(events),
            "attack_median_ms": float(np.median([event["attack_ms"] for event in events])) if events else None,
            "punch_median_db": float(np.median([event["punch_db"] for event in events])) if events else None,
            "events": events}


def solo_metrics(path, role, bpm, measure_attack):
    data = read_wave(path)
    expected_notes = 48 if measure_attack else 24
    duration_seconds = expected_notes // 2
    if abs(len(data) - duration_seconds * RATE) > 1:
        raise ValueError(f"{path.name}: expected a {duration_seconds}-second fixture")
    frequency, power = signal.welch(data, RATE, nperseg=8192, noverlap=6144,
                                    detrend=False, axis=0)
    mid = (data[:, 0] + data[:, 1]) / 2
    _, mid_power = signal.welch(mid, RATE, nperseg=8192, noverlap=6144, detrend=False)
    bands = {}
    for name, lo, hi in (("full", 20, 16000), ("250-1000", 250, 1000),
                         ("1000-4000", 1000, 4000), ("250-4000", 250, 4000)):
        mask = (frequency >= lo) & (frequency < hi)
        stereo_power = float(np.sum(np.mean(power[mask], axis=1)))
        mono_power = float(np.sum(mid_power[mask]))
        # Welch density is converted to mean-square for an explicit validity floor.
        band_ms = stereo_power * RATE / 8192
        loss = db10(stereo_power / max(mono_power, stereo_power * 1e-300)) if band_ms > 1e-12 else None
        bands[name] = {"fold_loss_db": loss, "stereo_band_rms_dbfs": db10(band_ms)}
    result = {"role": role, "source": fingerprint(path), "sample_rate": RATE,
              "samples_per_channel": len(data), "bands": bands,
              "expected_notes": expected_notes, "first_note_sec": 0.08, "note_interval_sec": 0.48,
              "velocity": 100, "midi_note": 36 if role == "perc" else None,
              "note_duration_sec": None if role == "perc" else 0.26}
    if role in ("strings", "choir"):
        result["sustained_transients"] = sustained_note_transients(data, expected_notes)
    for key, detected in (("percussive_transients", percussive_transients(data, bpm)),
                          ("strict_percussive_transients", strict_percussive_transients(data))):
        matched = []
        for number in range(expected_notes):
            expected = 0.08 + number * 0.48
            candidates = [event for event in detected["events"]
                          if expected - 0.015 <= event["flux_sec"] <= expected + 0.05]
            if candidates:
                event = max(candidates, key=lambda item: item["spectral_flux"])
                matched.append({"note": number + 1, "scheduled_sec": expected, **event})
        result[key] = {
            "method": detected["method"], "spectral_candidates": detected["spectral_candidates"],
            "method_version": detected.get("method_version"),
            "unmatched_or_duplicate_candidates": max(0, detected["count"] - len(matched)),
            "count": len(matched),
            "attack_median_ms": float(np.median([e["attack_ms"] for e in matched])) if matched else None,
            "punch_median_db": float(np.median([e["punch_db"] for e in matched])) if matched else None,
            "events": matched,
        }
    if measure_attack:
        broadband = transients(data)
        broadband_matched = []
        for number in range(expected_notes):
            expected = 0.08 + number * 0.48
            candidates = [event for event in broadband["events"]
                          if expected - 0.03 <= event["onset_sec"] <= expected + 0.18]
            if candidates:
                event = max(candidates, key=lambda item: item["spectral_flux"])
                broadband_matched.append({"note": number + 1, "scheduled_sec": expected, **event})
        result["transients"] = {"method": broadband["method"], "count": len(broadband_matched),
                                "attack_median_ms": float(np.median([e["attack_ms"] for e in broadband_matched])) if broadband_matched else None,
                                "punch_median_db": float(np.median([e["punch_db"] for e in broadband_matched])) if broadband_matched else None,
                                "events": broadband_matched}
    return result


def ir_metrics(path, scene):
    data = read_wave(path)
    peak = np.max(np.abs(data), axis=0)
    onset = []
    for ch in range(2):
        active = np.flatnonzero(np.abs(data[:, ch]) > peak[ch] * 1e-5)
        onset.append(float(active[0] / RATE * 1000) if len(active) else None)
    result = {"source": fingerprint(path), "sample_rate": RATE, "samples_per_channel": len(data),
              "predelay_ms": onset, "bands": {}}
    for frequency, limits in zip(IR_FREQS, IR_LIMITS[scene]):
        sos = signal.butter(4, (frequency / math.sqrt(2), frequency * math.sqrt(2)),
                            btype="bandpass", fs=RATE, output="sos")
        filtered = signal.sosfilt(sos, data, axis=0)
        channels = []
        for ch in range(2):
            power = filtered[:, ch] ** 2
            decay = np.cumsum(power[::-1], dtype=np.float64)[::-1]
            if decay[0] <= 1e-24:
                channels.append({"status": "INSUFFICIENT", "reason": "no band energy"})
                continue
            curve = 10 * np.log10(np.maximum(decay / decay[0], 1e-300))
            fit = None
            for end_db in (-35, -25):
                # Interpolate exact -5/end crossings. Requiring sampled points
                # strictly inside a 20 dB interval would always yield <20 dB.
                first, last = np.searchsorted(-curve, (5, -end_db))
                if first > 0 and last < len(curve) and last - first >= int(0.02 * RATE):
                    start_x = np.interp(-5, curve[first - 1:first + 1][::-1], np.array([first - 1, first])[::-1]) / RATE
                    end_x = np.interp(end_db, curve[last - 1:last + 1][::-1], np.array([last - 1, last])[::-1]) / RATE
                    indices = np.arange(first, last)
                    x = np.concatenate(([start_x], indices / RATE, [end_x]))
                    y = np.concatenate(([-5.0], curve[indices], [float(end_db)]))
                    slope, intercept = np.polyfit(x, y, 1)
                    residual = y - (slope * x + intercept)
                    variance = np.sum((y - np.mean(y)) ** 2)
                    r2 = float(1 - np.sum(residual * residual) / variance) if variance > 0 else 0.0
                    if slope < 0:
                        fit = {"rt60_sec": float(-60 / slope), "r2": r2,
                               "fit_range_db": [-5, end_db], "fit_samples": int(len(indices)),
                               "fitted_span_db": float(y[0] - y[-1])}
                        break
            if fit is None:
                channels.append({"status": "INSUFFICIENT", "reason": "no 20 dB decay interval"})
            else:
                fit["status"] = "PASS" if fit["r2"] >= 0.90 and fit["fitted_span_db"] >= 20 and limits[0] <= fit["rt60_sec"] <= limits[1] else "FAIL"
                channels.append(fit)
        result["bands"][str(frequency)] = {"limits_sec": limits, "channels": channels}
    result["predelay_limits_ms"] = IR_LIMITS[scene][-1]
    result["predelay_status"] = "PASS" if all(value is not None and IR_LIMITS[scene][-1][0] <= value <= IR_LIMITS[scene][-1][1] for value in onset) else "FAIL"
    return result


def stress_metrics(directory=AUDIO):
    sfx_path, bgm_path = directory / "stress_sfx.wav", directory / "stress_bgm.wav"
    sfx, bgm = read_wave(sfx_path), read_wave(bgm_path)
    if len(sfx) != len(bgm) or len(sfx) < int(1.1 * RATE):
        raise ValueError("stress tracks have unequal or insufficient duration")
    sos = signal.butter(4, (2000, 6000), btype="bandpass", fs=RATE, output="sos")
    sfx_filtered = signal.sosfilt(sos, sfx, axis=0)
    bgm_filtered = signal.sosfilt(sos, bgm, axis=0)
    section = slice(RATE, int(1.1 * RATE))
    sfx_rms = float(np.sqrt(np.mean(sfx_filtered[section] ** 2)))
    bgm_rms = float(np.sqrt(np.mean(bgm_filtered[section] ** 2)))
    if min(sfx_rms, bgm_rms) < 1e-8:
        raise ValueError("stress onset has silent SFX or BGM band")
    return {"sfx_source": fingerprint(sfx_path), "bgm_source": fingerprint(bgm_path),
            "sample_rate": RATE, "frequency_hz": [2000, 6000], "onset_window_sec": [1.0, 1.1],
            "window_samples_per_channel": len(sfx[section]), "sfx_rms_dbfs": db20(sfx_rms),
            "bgm_rms_dbfs": db20(bgm_rms), "sfx_over_bgm_db": db20(sfx_rms / bgm_rms)}


def check(status, detail):
    return {"status": status, "detail": detail}


def combine(statuses):
    if "FAIL" in statuses:
        return "FAIL"
    if not statuses or "INSUFFICIENT" in statuses:
        return "INSUFFICIENT"
    return "PASS"


def leq(value, limit):
    return "INSUFFICIENT" if value is None or not np.isfinite(value) else "PASS" if value <= limit else "FAIL"


def between(value, limits):
    return "INSUFFICIENT" if value is None or not np.isfinite(value) else "PASS" if limits[0] <= value <= limits[1] else "FAIL"


def evaluate_scene(scene, data, complete, *, macro_v2=False):
    gates = {}
    for gate in ("G01", "G03", "G04", "G05", "G06", "G07", "G08", "G09", "MONO", "G10", "G11", "G12", "G13", "G14"):
        gates[gate] = check("INSUFFICIENT", "required input or measurement unavailable")
    needed = [data.get(name, {}) for name in ("P0", "P1", "P2", "P3")]
    input_checks = ["PASS" if "lufs" in item else item.get("input_status", "INSUFFICIENT") for item in needed]
    gates["G01"] = check(combine(input_checks), "P0–P3 decoded, stereo and non-silent")
    p1, p3 = data.get("P1", {}), data.get("P3", {})
    if "lufs" not in p1 or "lufs" not in p3:
        return gates
    gates["G03"] = check(leq(abs(p3["lufs"] - p1["lufs"]), 1.5), f"Δ {p3['lufs'] - p1['lufs']:+.3f} LU; limit ±1.5")
    short = []
    for name, limit in (("p10", 2), ("p50", 1.5), ("p90", 2), ("span", 2)):
        delta = p3["short_term"][name] - p1["short_term"][name]
        short.append((name, delta, limit))
    gates["G04"] = check(combine([leq(abs(v), lim) for _, v, lim in short]), ", ".join(f"{name} {v:+.2f}/{lim:g}" for name, v, lim in short) + " LU")
    comparisons = []
    for index, name in enumerate(BAND_NAMES):
        reference, actual = p1["bands"][name], p3["bands"][name]
        diff_db = db10(actual / reference) if reference > 0 else None
        # Phase 8 Erratum E3 (#183): only the verified v2 macro64 performance
        # gets extra positive high-band headroom. All lower bounds are fixed.
        if index == 4 and scene == "sanctuary" and (macro_v2 or reference < 0.005):
            diff = (actual - reference) * 100
            status = between(diff, (-0.25, 0.60)) if macro_v2 else leq(abs(diff), 0.25)
            description = f"{name} {diff:+.3f} pp " + ("(-0.25/+0.60)" if macro_v2 else "(±0.25)")
        elif macro_v2 and index == 4 and scene in ("combat", "boss_rage"):
            status = between(diff_db, (-1.8, 6.5))
            description = f"{name} {fmt(diff_db)} dB (-1.8/+6.5)"
        else:
            limit = (2, 1.5, 1.5, 1.5, 1.8)[index]
            status = leq(abs(diff_db) if diff_db is not None else None, limit)
            description = f"{name} {diff_db:+.3f} dB (±{limit})" if diff_db is not None else f"{name} insufficient"
        comparisons.append((status, description))
    gates["G05"] = check(combine([x[0] for x in comparisons]), "; ".join(x[1] for x in comparisons))
    stereo_result = p3["stereo"]
    corr_limits, sm_limits = STEREO_LIMITS[scene]
    gates["G06"] = check(between(stereo_result["correlation"], corr_limits), f"{stereo_result['correlation']}, limits {corr_limits}")
    gates["G07"] = check(between(stereo_result["side_mid_db"], sm_limits), f"{stereo_result['side_mid_db']} dB, limits {sm_limits}")
    low = [between(stereo_result["low_correlation"], (0.9, 1)), leq(stereo_result["low_side_mid_db"], -15)]
    gates["G08"] = check(combine(low), f"low correlation {stereo_result['low_correlation']}, S/M {stereo_result['low_side_mid_db']} dB")
    gates["G09"] = check("PASS" if stereo_result["valid_window_count"] and not stereo_result["dangerous_runs"] else "FAIL" if stereo_result["dangerous_runs"] else "INSUFFICIENT", f"{len(stereo_result['dangerous_runs'])} dangerous runs, {stereo_result['valid_window_count']} valid windows")
    solo = data.get("solo", {})
    role_names = [role for role in ROLES if scene != "sanctuary" or role != "brass"]
    solo_checks, solo_details = [], []
    for role in role_names:
        item = solo.get(role, {})
        loss = item.get("bands", {}).get("250-4000", {}).get("fold_loss_db")
        status = item.get("input_status", "INSUFFICIENT") if "error" in item else leq(loss, 3)
        solo_checks.append(status)
        solo_details.append(f"{role} {fmt(loss)} dB {status}")
    gates["MONO"] = check(combine(solo_checks), "; ".join(solo_details))
    ir = data.get("IR")
    if complete and ir and "bands" in ir:
        checks = [channel["status"] for band in ir["bands"].values() for channel in band["channels"]]
        checks.append(ir["predelay_status"])
        gates["G10"] = check(combine(checks), "six octave bands × two channels plus total pre-delay")
    diffs = [p3["lra"] - p1["lra"], p3["crest_db"] - p1["crest_db"]]
    crest = between(diffs[1], (-1.5, 2.5)) if macro_v2 else leq(abs(diffs[1]), 1.5)
    gates["G11"] = check(combine([leq(abs(diffs[0]), 2), crest]), f"Δ LRA {diffs[0]:+.2f} LU, Δ crest {diffs[1]:+.2f} dB")
    reference = p1.get("percussive_transients", {})
    mix = p3.get("percussive_transients", {})
    role = "pluck" if scene == "sanctuary" else "perc"
    fixture = solo.get(role, {}).get("percussive_transients", {})
    detail = f"P1 mix / P3 mix / P3 {role} short 2–6 kHz onsets {reference.get('count', '—')}/{mix.get('count', '—')}/{fixture.get('count', '—')}"
    if all(item.get("count", 0) >= 20 for item in (reference, mix, fixture)):
        attack_diff = mix["attack_median_ms"] - reference["attack_median_ms"]
        punch_diff = mix["punch_median_db"] - reference["punch_median_db"]
        checks = [between(fixture["attack_median_ms"], (2, 12)), between(mix["attack_median_ms"], (2, 12)),
                  leq(abs(attack_diff), 5), leq(abs(punch_diff), 2)]
        detail += (f"; attack P1/P3 mix {reference['attack_median_ms']:.1f}/{mix['attack_median_ms']:.1f} ms"
                   f" (Δ {attack_diff:+.1f}, limit ±5; P3 mix 2–12), P3 {role} {fixture['attack_median_ms']:.1f} ms (2–12),"
                   f" mix punch Δ {punch_diff:+.2f} dB (±2)")
        gates["G12"] = check(combine(checks), detail)
    else:
        gates["G12"] = check("INSUFFICIENT", detail + "; both mix proxies and identified fixture each require ≥20")
    gates["G13"] = check(leq(p3["full_capture_true_peak_dbtp"], -1), f"P3 full capture {p3['full_capture_true_peak_dbtp']} dBTP; P4 checked globally")
    gates["G14"] = check("PASS" if p3["full_capture_clip_samples"] == 0 else "FAIL", f"P3 full capture {p3['full_capture_clip_samples']} clipped channel-samples; P4 checked globally")
    return gates


def midi_reports():
    result = {}
    for scene in SCENES:
        path = ROOT / "docs" / "architecture" / "music_processing" / "reports" / f"{scene}_report.json"
        try:
            summary = json.loads(path.read_text(encoding="utf-8"))["summary"]
            ok = summary["truncated_count"] == 0 and summary["all_integrity_ok"] is True and summary["total_files"] > 0
            result[scene] = check("PASS" if ok else "FAIL", f"truncated_count={summary['truncated_count']}; integrity={summary['all_integrity_ok']}")
        except (OSError, ValueError, KeyError, TypeError) as exc:
            result[scene] = check("INSUFFICIENT", str(exc))
    return result


def fmt(value, digits=2):
    return "INSUFFICIENT" if value is None else f"{value:.{digits}f}"


def legacy_test_evidence():
    v134 = (ROOT / "tests" / "validate_v134_juice_audio.mjs").read_text(encoding="utf-8")
    v162 = (ROOT / "tests" / "validate_v162_audio_tiers_and_polish.mjs").read_text(encoding="utf-8")
    v134_lines = [line.strip() for line in v134.splitlines() if "assert.equal(getGachaMarbleRarityTier" in line]
    return {"v134_relevant_assertions": v134_lines,
            "v134_legendary_assertions": sum("legendary" in line for line in v134_lines),
            "v134_ultra_assertions": sum("ultra" in line for line in v134_lines),
            "v162_has_v174": "v174" in v162,
            "v162_has_v163": "20261208-v163" in v162,
            "v162_preserves_min_13": "matches.length >= 13" in v162,
            "v162_forbids_v162": "indexHtml.includes('20261208-v162'), false" in v162}


def legacy_baseline_evidence():
    path = AUDIO / "legacy.json"
    try:
        legacy = json.loads(path.read_text(encoding="utf-8"))
        entries = []
        for name, expected in sorted(legacy["hashes"].items()):
            if not name.endswith("_P2"):
                continue
            wav = AUDIO / f"{name}.wav"
            try:
                with wav.open("rb") as stream:
                    actual = hashlib.file_digest(stream, "sha256").hexdigest()
                status = "PASS" if actual == expected else "FAIL"
            except OSError:
                actual, status = None, "INSUFFICIENT"
            entries.append({"name": name, "expected": expected, "actual": actual, "status": status})
        return {"legacy_hash": legacy.get("legacyHash"), "entries": entries}
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return {"error": str(exc), "entries": []}


def nested(record, *keys):
    value = record
    for key in keys:
        if not isinstance(value, dict):
            return None
        value = value.get(key)
    return value


def scene_comparison_rows(scene, data, gates):
    """Build side-by-side values; only P3-versus-P1 decides thresholds."""
    positions = [data.get(position, {}) for position in ("P1", "P2", "P3")]
    rows = []

    def append(label, values, criterion, status="参考"):
        rows.append((label, *values, criterion, status))

    def numeric(label, keys, criterion, digits=2):
        values = [nested(position, *keys) for position in positions]
        append(label, [fmt(value, digits) for value in values], criterion)

    def difference_status(values, limit):
        if values[0] is None or values[2] is None:
            return "INSUFFICIENT"
        return leq(abs(values[2] - values[0]), limit)

    sources = []
    for position in positions:
        if "source" not in position or "window_samples_per_channel" not in position:
            sources.append("INSUFFICIENT")
        else:
            sources.append(f"{position['sample_rate']} Hz / {position['window_samples_per_channel']} 样本/声道")
    append("G01 输入与分析样本", sources, "四个位置均为双声道有效数据", gates["G01"]["status"])
    values = [position.get("lufs") for position in positions]
    append("G03 LUFS-I", [fmt(value) for value in values], "P3−P1 绝对差 ≤1.5 LU", difference_status(values, 1.5))
    numeric("G03 有效积分块数", ("lufs_i_blocks",), "400 ms 块、100 ms 步进")
    for name, label, limit in (("min", "最小值", None), ("p10", "P10", 2), ("p50", "P50", 1.5),
                               ("p90", "P90", 2), ("max", "最大值", None), ("span", "P90−P10", 2)):
        values = [nested(position, "short_term", name) for position in positions]
        criterion = f"P3−P1 绝对差 ≤{limit:g} LU" if limit is not None else "有效窗口参考读数"
        status = difference_status(values, limit) if limit is not None else "参考"
        append(f"G04 LUFS-S {label}", [fmt(value) for value in values], criterion, status)
    numeric("G04 LUFS-S 有效窗口数", ("short_term", "valid_windows"), "3 秒窗、100 ms 步进", digits=0)

    for index, name in enumerate(BAND_NAMES):
        values = [nested(position, "bands", name) for position in positions]
        rendered = [f"{value * 100:.3f}%" if value is not None else "INSUFFICIENT" for value in values]
        if values[0] is None or values[2] is None:
            criterion, status = "P3 与 P1 占比比较", "INSUFFICIENT"
        elif index == 4 and scene == "sanctuary" and values[0] < 0.005:
            delta = (values[2] - values[0]) * 100
            criterion, status = f"Δ {delta:+.3f} pp，绝对值 ≤0.25 pp", leq(abs(delta), 0.25)
        else:
            limit = (2, 1.5, 1.5, 1.5, 1.8)[index]
            delta = db10(values[2] / values[0]) if values[0] > 0 else None
            criterion = f"Δ {fmt(delta, 3)} dB，绝对值 ≤{limit:g} dB"
            status = leq(abs(delta) if delta is not None else None, limit)
        append(f"G05 频带 {name} Hz", rendered, criterion, status)

    corr_limits, sm_limits = STEREO_LIMITS[scene]
    for label, key, limits in (("G06 全频相关", "correlation", corr_limits),
                               ("G07 全频 S/M dB", "side_mid_db", sm_limits),
                               ("G08 低频相关", "low_correlation", (0.9, 1))):
        values = [nested(position, "stereo", key) for position in positions]
        append(label, [fmt(value, 3) for value in values], f"P3 在 {limits}", between(values[2], limits))
    low_sm = [nested(position, "stereo", "low_side_mid_db") for position in positions]
    append("G08 低频 S/M dB", [fmt(value) for value in low_sm], "P3 ≤−15 dB", leq(low_sm[2], -15))
    danger = []
    for position in positions:
        stereo_data = position.get("stereo", {})
        if "dangerous_runs" not in stereo_data:
            danger.append("INSUFFICIENT")
        else:
            danger.append(f"{len(stereo_data['dangerous_runs'])} 段 / {stereo_data['valid_window_count']} 有效窗")
    append("G09 负相关危险", danger, "P3 无 ≥200 ms 危险段", gates["G09"]["status"])
    for name in ("full", *BAND_NAMES, "250-4000"):
        numeric(f"混音 MONO 折叠损失 {name} Hz dB", ("stereo", "mono_loss_db", name), "混音参考，单声部以下表判定")
    for role in ROLES:
        if scene == "sanctuary" and role == "brass":
            continue
        item = data.get("solo", {}).get(role, {})
        loss = nested(item, "bands", "250-4000", "fold_loss_db")
        status = item.get("input_status", "INSUFFICIENT") if "error" in item else leq(loss, 3)
        append(f"MONO 单轨 {role} 损失 dB", ["无独立轨", "无独立轨", fmt(loss)], "P3 单轨 ≤3 dB", status)

    ir = data.get("IR", {})
    for frequency, limits in zip(IR_FREQS, IR_LIMITS[scene]):
        band = ir.get("bands", {}).get(str(frequency), {})
        channels = band.get("channels", [])
        if len(channels) == 2:
            values = [f"{fmt(channel.get('rt60_sec'), 3)} s / R² {fmt(channel.get('r2'), 3)}" for channel in channels]
            status = combine([channel["status"] for channel in channels])
            rendered = "L " + values[0] + "; R " + values[1]
        else:
            rendered, status = "INSUFFICIENT", "INSUFFICIENT"
        append(f"G10 IR {frequency} Hz T60", ["无独立 IR", "无独立 IR", rendered],
               f"双声道 {limits[0]:.2f}–{limits[1]:.2f} s，R² ≥0.90", status)
    predelay = ir.get("predelay_ms")
    append("G10 IR 预延迟 ms", ["无独立 IR", "无独立 IR", str(predelay) if predelay is not None else "INSUFFICIENT"],
           f"双声道 {IR_LIMITS[scene][-1]} ms", ir.get("predelay_status", "INSUFFICIENT"))

    for label, key, limit in (("G11 LRA LU", "lra", 2), ("G11 Crest dB", "crest_db", 1.5)):
        values = [position.get(key) for position in positions]
        append(label, [fmt(value) for value in values], f"P3−P1 绝对差 ≤{limit:g}", difference_status(values, limit))
    numeric("G11 LRA 有效窗口数", ("lra_valid_windows",), "3 秒窗、1 秒步进", digits=0)
    numeric("RMS dBFS", ("rms_dbfs",), "双声道均方根，参考")
    numeric("采样峰值 dBFS", ("sample_peak_dbfs",), "稳态片段采样峰，参考")
    numeric("G13 稳态真峰值 dBTP", ("true_peak_dbtp",), "参考，P3 全文件及 P4 判 ≤−1 dBTP")
    full_peaks = [fmt(position.get("full_capture_true_peak_dbtp")) for position in positions]
    append("G13 全文件真峰值 dBTP", full_peaks, "P3 ≤−1 dBTP；P4 另列", gates["G13"]["status"])
    clipping = [position.get("clip_samples") for position in positions]
    append("G14 稳态削波采样数", [fmt(value, 0) for value in clipping], "参考，P3 全文件及 P4 必须为 0")
    full_clips = [fmt(position.get("full_capture_clip_samples"), 0) for position in positions]
    append("G14 全文件削波采样数", full_clips, "P3 = 0；P4 另列", gates["G14"]["status"])

    onset_counts = [nested(position, "percussive_transients", "count") for position in positions]
    role = "pluck" if scene == "sanctuary" else "perc"
    fixture = nested(data, "solo", role, "percussive_transients") or {}
    counts_status = combine(["INSUFFICIENT" if value is None or value < 20 else "PASS"
                             for value in (onset_counts[0], onset_counts[2], fixture.get("count"))])
    append("G12 同带混音有效 onset 数", [fmt(value, 0) for value in onset_counts],
           f"P1、P3 及 P3 {role} 单轨各 ≥20", counts_status)
    for metric, label, limit in (("attack_median_ms", "attack 中位 ms", 5),
                                 ("punch_median_db", "Punch 中位 dB", 2)):
        values = [nested(position, "percussive_transients", metric) for position in positions]
        status = difference_status(values, limit) if counts_status == "PASS" else "INSUFFICIENT"
        criterion = f"P3−P1 绝对差 ≤{limit}"
        if metric == "attack_median_ms":
            criterion += "，且 P3 为 2–12 ms"
            status = combine([status, between(values[2], (2, 12))])
        append(f"G12 混音 {label}", [fmt(value) for value in values], criterion, status)
    fixture_attack = fixture.get("attack_median_ms")
    fixture_status = between(fixture_attack, (2, 12)) if fixture.get("count", 0) >= 20 else "INSUFFICIENT"
    append(f"G12 {role} 单轨 attack 中位 ms", ["无独立轨", "无独立轨", fmt(fixture_attack)],
           "P3 单轨 2–12 ms", fixture_status)
    for frequency in IR_FREQS:
        values = [nested(position, "effective_decays", str(frequency)) for position in positions]
        rendered = [f"{item['count']} 个 / {fmt(item['median_sec'], 3)} s" if item else "INSUFFICIENT" for item in values]
        ref = values[0].get("median_sec") if values[0] else None
        actual = values[2].get("median_sec") if values[2] else None
        delta = actual - ref if ref is not None and actual is not None else None
        criterion = f"每侧 ≥5 个已核实尾音，Δ {fmt(delta, 3)} s 的绝对值建议 ≤0.35 s"
        append(f"自然尾音候选 {frequency} Hz", rendered, criterion, "INSUFFICIENT")
    return rows


def make_report(result, mode):
    lines = ["# BGM 离线 DSP 测量报告", "", f"测量时间 UTC {result['_meta']['utc']}。运行模式 `{mode}`。", "",
             "## 四场景结果", "",
             "P1 母带@Stem链是玩家实际听到的 MP3，取原始母带乘各场景 stem gain（依次 0.72 / 0.78 / 0.82 / 0.86），再经 StemBgmPlayer 链，含 160 Hz +1.6 dB、14.8 kHz 低通和 11% 混响。它不是原始 MP3。四首原始 MP3 的全曲 EBU R128 约为 −11.4 / −11.2 / −10.6 / −10.9 LUFS，下文 P0 为对应 16 小节测量。以 P1 比较同一汇合点的新版合成。独立 IR 能验证合成空间设计，不能代替母带自然尾音比对。", "",
             "| 场景 | P1 母带@Stem链 LUFS-I | 旧版 LUFS-I | 新版 LUFS-I | 新版−P1 LU | 新版全段 dBTP | 场景门槛 |",
             "|---|---:|---:|---:|---:|---:|---|"]
    for scene in SCENES:
        data = result.get(scene, {})
        levels = [nested(data, position, "lufs") for position in ("P1", "P2", "P3")]
        delta = levels[2] - levels[0] if None not in (levels[0], levels[2]) else None
        peak = nested(data, "P3", "full_capture_true_peak_dbtp")
        gates = result["_scene_gates"][scene]
        verdict = combine([gate["status"] for gate in gates.values()]) if mode == "full" else "INSUFFICIENT"
        lines.append("| " + " | ".join([scene, *map(fmt, levels), fmt(delta), fmt(peak), verdict]) + " |")
    lines += ["", "## 方法与证据边界", "",
             "- P0 使用指定 ffprobe 核验并由指定 ffmpeg 完整解码原 MP3。P1、P2、P3 为浏览器导出的 48 kHz、双声道 FLOAT WAV。",
             "- P0 从解码起点跳过 2 小节。P1–P3 从 0.08 秒起点跳过 2 小节。各自截取后续 16 小节，稳态统计不含预热及尾音。真峰值和削波额外检查整个采集文件。",
             "- K 加权采用 48 kHz BS.1770 系数，400 ms、100 ms 步进与 -70 LUFS / 相对 -10 LU 门。短时为 3 秒 / 100 ms，LRA 单独以 3 秒 / 1 秒窗口和 -70 / 相对 -20 LU 门计算。",
             "- 五频段为 8192 点 Hann、75% 重叠 Welch 功率积分。真峰值为 4 倍多相重构估计。左右相关为去均值 Pearson，400 ms / 100 ms。有效窗双声道均方须大于 1e-7，连续至少两个危险读数计为 ≥200 ms。",
             "- 完全单声道的 S/M 为负无穷。JSON 为保持可移植性以 -3000 dB 表示该数值下限，不将其视为测量缺失。",
             "- IR 使用独立真实双声道脉冲响应，每倍频程 4 阶带通、Schroeder 反向积分，优先 -5 至 -35 dB 的 T30，不足时采用 -5 至 -25 dB 的 T20。拟合跨度至少 20 dB，端点由相邻采样插值得出。预延迟来自原始 IR 双声道首次超过各自峰值 1e-5 的采样。",
             f"- G12 方法版本 `{ONSET_METHOD_VERSION}`。在 2–6 kHz 用相同通量定位及 1 ms、3 ms 平滑的立体声功率包络，在一个 16 分音符时值内寻找最近显著局部谷底和邻近显著峰。谷底相对峰的幅度显著度至少为峰值 10%，或者谷底自身低于峰值 10% 以覆盖接近静音的起点。谷底到峰的能量至少增加一倍，局部峰达到附近固定窗口最大值的 90%。10% 至 90% 上升段允许不超过总幅度 10% 的短暂回落，不跨前一个通量事件。后续延音长度不参与事件筛选。",
             "- P1、P3 混音起音是相同声学口径的代理，不证明乐器身份。Sanctuary 用 pluck，其余用 perc，G12 单轨为 48 个音符。两份混音及单轨各 ≥20 个有效事件，P3 混音及单轨的 attack 都须为 2–12 ms，混音间 attack 差 ≤5 ms、Punch 差 ≤2 dB。原全频包络代理及严格尾窗筛法仅作对照。",
             "- strings / choir 长音用已知计划时刻 80 ms + n×480 ms 的 24 个 260 ms 观察窗，按双声道宽带 1 ms RMS 包络与窗口峰值计算 10%→90% 起音和 Punch。长音只报告测量结果，不套用打击乐 2–12 ms 门槛，也不将它当作母带同乐器对照。",
             "- MONO 对每个已知声部独立计算 250–4000 Hz 的立体声平均功率与折叠 Mid 功率比，允许损失 ≤3 dB。Sanctuary 不生成 brass；无有效频带能量不判通过。混音与单轨是不同证据，均保留读数。",
             "- 自然尾音筛选采用倍频程带通、20 ms 均方加 100 ms 平滑，寻找 ≥20 dB、R² ≥0.90 且反弹不超过 2 dB 的候选。混合音乐未能证实各候选为孤立自然尾音前，对齐结论保持 INSUFFICIENT。",
             "- G21 使用 1.000–1.100 秒的预警窗口及 2–6 kHz 带通，前提是 stress_sfx 为关键预警单独轨。单轨波形无法证明它不混有其他 SFX。", "",
             "## 逐场景对照与判定", "",
             "P1 为正式 Stem 链母带，P2 为改动前合成基线，P3 为新版。门槛只比较 P3 与 P1，P2 供变化参考。P0 的原 MP3 读数另列。", ""]
    for scene in SCENES:
        data = result.get(scene, {})
        gates = result.get("_scene_gates", {}).get(scene, {})
        lines += [f"### {scene}", "", "| 指标 | P1 母带@Stem链 | P2 旧基线 | P3 新版 | 门槛 | 判定 |",
                  "|---|---:|---:|---:|---|---|"]
        for row in scene_comparison_rows(scene, data, gates):
            lines.append("| " + " | ".join(str(value) for value in row) + " |")
        lines += ["", "每项判定为对应子项结果，G10、G11、G12 等完整门禁的综合结果如下。", "",
                  "| 门禁 | 结果 | 实际读数和条件 |", "|---|---|---|"]
        for name, item in gates.items():
            lines.append(f"| {name} | {item['status']} | {item['detail']} |")
        for position in ("P0", "P1", "P2", "P3"):
            metrics = data.get(position, {})
            if "lufs" not in metrics:
                lines += ["", f"- {position} 未测或输入不足。{metrics.get('error', '')}"]
                continue
            source = metrics["source"]["path"]
            start = metrics["window_start_sec"]
            end = start + metrics["window_duration_sec"]
            stereo = metrics["stereo"]
            danger_runs = json.dumps(stereo["dangerous_runs"], ensure_ascii=False)
            lines += ["", f"- {position} 来源 `{source}`，采样区间 {start:.4f}–{end:.4f} 秒，400 ms 危险连续段 {danger_runs}。逐窗相关读数见 `scratch/bgm_alignment_audio/metrics.json`。"]
            if position != "P0":
                continue
            short = metrics["short_term"]
            bands = ", ".join(f"{name} {metrics['bands'][name] * 100:.3f}%" for name in BAND_NAMES)
            st = metrics["stereo"]
            lines += [f"  原 MP3 片段 {metrics['window_samples_per_channel']} 样本/声道。LUFS-I {metrics['lufs']:.2f}，LUFS-S min/P10/P50/P90/max {short['min']:.2f}/{short['p10']:.2f}/{short['p50']:.2f}/{short['p90']:.2f}/{short['max']:.2f}，有效 {short['valid_windows']} 窗，LRA {metrics['lra']:.2f}，RMS {fmt(metrics['rms_dbfs'])} dBFS，采样峰 {fmt(metrics['sample_peak_dbfs'])} dBFS，真峰 {fmt(metrics['true_peak_dbtp'])} dBTP，Crest {fmt(metrics['crest_db'])} dB。",
                      f"  频段 {bands}。全频相关 {fmt(st['correlation'], 3)}，S/M {fmt(st['side_mid_db'])} dB，低频相关 {fmt(st['low_correlation'], 3)}，低频 S/M {fmt(st['low_side_mid_db'])} dB。MONO 折叠损失全频/250–4 kHz {fmt(st['mono_loss_db']['full'])}/{fmt(st['mono_loss_db']['250-4000'])} dB。",
                      f"  400 ms 有效相关窗 {st['valid_window_count']}，危险连续段 {json.dumps(st['dangerous_runs'], ensure_ascii=False)}。逐窗读数和各频段折叠损失见 `scratch/bgm_alignment_audio/metrics.json`。"]
            decays = metrics.get("effective_decays", {})
            decay_summary = ", ".join(f"{frequency} Hz {decays.get(str(frequency), {}).get('count', '—')} 个 / {fmt(decays.get(str(frequency), {}).get('median_sec'), 3)} s" for frequency in IR_FREQS)
            lines.append(f"  自然尾音候选 {decay_summary}，候选身份未隔离核实。")
        lines += ["", "独立声部 MONO 折叠及瞬态", "", "| 声部 | 250–4000 Hz 折叠损失 dB | 频段 RMS dBFS | onset 数 | attack 中位 ms | Punch 中位 dB |",
                  "|---|---:|---:|---:|---:|---:|"]
        for role in ROLES:
            if scene == "sanctuary" and role == "brass":
                continue
            item = data.get("solo", {}).get(role, {})
            band = item.get("bands", {}).get("250-4000", {})
            transient = item.get("sustained_transients" if role in ("strings", "choir") else "percussive_transients", {})
            lines.append(f"| {role} | {fmt(band.get('fold_loss_db'))} | {fmt(band.get('stereo_band_rms_dbfs'))} | {transient.get('count', '—')} | {fmt(transient.get('attack_median_ms'))} | {fmt(transient.get('punch_median_db'))} |")
        for position in ("P0", "P1", "P2", "P3"):
            for key, label in (("percussive_transients", "同带上升沿"), ("strict_percussive_transients", "严格尾窗对照"), ("transients", "旧全频代理")):
                transient = data.get(position, {}).get(key, {})
                lines.append(f"| {position} {label} | — | — | {transient.get('count', '—')} | {fmt(transient.get('attack_median_ms'))} | {fmt(transient.get('punch_median_db'))} |")
        ir = data.get("IR", {})
        lines += ["", "IR 测量", "", "| 频率 Hz | 限值 s | 左 T60 / R² / 拟合 | 右 T60 / R² / 拟合 |", "|---:|---|---|---|"]
        for frequency in IR_FREQS:
            band = ir.get("bands", {}).get(str(frequency))
            if not band:
                lines.append(f"| {frequency} | — | INSUFFICIENT | INSUFFICIENT |")
                continue
            def channel_text(channel):
                if "rt60_sec" not in channel:
                    return f"{channel['status']} {channel.get('reason', '')}"
                return f"{channel['rt60_sec']:.3f} / {channel['r2']:.3f} / {channel['fit_range_db']} {channel['status']}"
            lines.append(f"| {frequency} | {band['limits_sec']} | {channel_text(band['channels'][0])} | {channel_text(band['channels'][1])} |")
        lines += ["", f"预延迟 L/R {ir.get('predelay_ms', 'INSUFFICIENT')} ms，要求 {ir.get('predelay_limits_ms', '—')} ms。自然尾音候选不是房间 RT60，其来源身份尚未隔离核实。", ""]
    lines += ["## G12 方法校准与历史对照", "",
              "- 圣所上次未通过的读数为拨弦单轨 0.00 ms，混音 4.00 / 2.00 ms。声部已有线性起音、衰减和短激励。此前去脉冲检测从 0.12 FS 开始介入，误改正常拨弦瞬态。现从 0.28 FS 开始判别，仍低于 0.35 FS 候选线，保留相邻差分与背景的 8 倍判据。冷验收返工将 P3 混音自身 2–12 ms 检查由圣所扩展到四场景。",
              f"- 本次圣所实测为 {result['_scene_gates']['sanctuary']['G12']['detail']}。",
              "- 早先使用 2–6 kHz 通量定位、全频包络计算时，P1 / P3 的 attack 中位数依次为 Sanctuary 23.5 / 8 ms、Combat 31 / 16 ms、Boss Calm 16 / 9 ms、Boss Rage 17 / 10 ms。这是当时渲染的历史诊断值，不是本次新方法的测量值。",
              "- 初版 160–220 ms 尾窗筛法曾得到 P1 / P3 有效候选数 8 / 1、34 / 22、1 / 0、18 / 2。该筛法会受到下一个 16 分音符及其延音干扰，因此保留为对照，不作为 G12 门槛。",
              "- 固定合成校准采用 48 kHz、24 次、0.48 秒间隔及 seed 3。25 ms 线性上升后叠加 90 ms 指数衰减的宽带噪声，已知 10%→90% 为 19.8 ms。单纯最近谷底测得中位 2 ms，使用显著局部谷底为 20 ms，匹配 19 / 24 次。",
              "- 另一组固定校准中，3800 Hz 目标音为 12 ms 线性上升，前方 70 ms 有较弱 2400 Hz 音。全局谷底法可用 0 / 24 次，显著局部谷底法为 24 / 24 次，起点中位偏差 +2 ms、attack 中位 9 ms。前音与目标等强时两法均 0 / 24，不能以该方法证明强遮盖下的起音。",
              "- 仅按左侧显著度选择谷底的版本，对 Sanctuary 拨弦单轨的计划起音匹配为 0 / 24，因为起点前为极安静的衰减尾音。增加不高于峰值 10% 的近静音基线分支后，固定的微弱尾音加 6 ms 合成起音为 24 / 24、中位 6 ms，Sanctuary 拨弦为 20 / 24。此分支依据 10% 起音定义，不根据混音对标差值选择。",
              "- 独立受控密集样本采用 144 BPM、连续 24 个 16 分音符、6 ms 上升与 180 ms 指数尾音。新方法匹配 23 / 24，严格 160–220 ms 尾窗方法为 0 / 24，后者不应成为密集音乐的硬门槛。",
              "- 短打击检测器此前未检出 strings / choir 的计划起音，现在另用宽带计划窗测量这两种长音。两种方法的候选不能证明混音中的乐器身份。受控 2 ms 短起音经 3 ms 平滑后约测为 4 ms，短瞬态仍有平滑偏差。",
              "- 固定校准未证明所有乐器或混音都能准确分离。特别是连续声、低频乐器和钟声也可能产生 2–6 kHz 起音，混音读数不代表已识别出具体乐器。", "",
              "## 全局门禁", "", "| 门禁 | 结果 | 实际读数和条件 |", "|---|---|---|"]
    for name, item in result.get("_global_gates", {}).items():
        lines.append(f"| {name} | {item['status']} | {item['detail']} |")
    legacy = result["_legacy_test_evidence"]
    rarity_note = ("六种稀有弹珠样例的判定从 `ultra` 同步为 `legendary`"
                   if legacy["v134_legendary_assertions"] and not legacy["v134_ultra_assertions"]
                   else "`ultra` 到 `legendary` 的断言同步尚未在当前测试源确认")
    version_note = ("缓存版本断言从 `v163` 同步到 `v174`"
                    if legacy["v162_has_v174"] and not legacy["v162_has_v163"]
                    else "`v163` 到 `v174` 的断言同步尚未在当前测试源确认")
    lines += ["", "P4 默认及最大音量的完整读数、MIDI 完整性结果和每场景原始数值保存在 `scratch/bgm_alignment_audio/metrics.json`。其余 G15–G20、G22–G36 属于其他测试，本文不代判。", "",
              "## 旧测试同步说明", "",
              f"- `validate_v134_juice_audio.mjs` 第 369–381 行，{rarity_note}。现有 `getGachaMarbleRarityTier` 对 laser 等六种高稀有度样例已返回 `legendary`。只同步预期与提示文字，保留高稀有度判断和声音调用断言。",
              f"- `validate_v162_audio_tiers_and_polish.mjs` 第 365–373 行，{version_note}。当前 `sw.js` 的 `CACHE_VERSION` 与 `index.html` 均使用 `v20261208-v174`。检查至少 13 处版本戳及禁止 v162 残留这两条约束"
              + ("均保留。" if legacy["v162_preserves_min_13"] and legacy["v162_forbids_v162"] else "未全部确认。"), ""]
    baseline = legacy_baseline_evidence()
    entries = baseline["entries"]
    baseline_status = combine([entry["status"] for entry in entries]) if len(entries) == 10 else "INSUFFICIENT"
    lines += ["## 旧引擎基线与重跑", "",
              f"原始 `src/music_engine.js` 的基线 SHA-256 记录为 `{baseline.get('legacy_hash', 'INSUFFICIENT')}`。`scratch/bgm_alignment_audio/legacy.json` 与以下十份 P2 是唯一的旧合成基线，不得删除或用新引擎覆盖。当前文件数 {len(entries)}，按 `legacy.json` 校验结果为 **{baseline_status}**。", "",
              "| P2 基线文件 | legacy.json SHA-256 | 当前文件校验 |", "|---|---|---|"]
    for entry in entries:
        lines.append(f"| `{entry['name']}.wav` | `{entry['expected']}` | {entry['status']} |")
    if baseline.get("error"):
        lines.append(f"| legacy.json | {baseline['error']} | INSUFFICIENT |")
    lines += ["", "从仓库根目录完整重跑 Chrome 离线渲染与本报告，命令如下。测试使用自己的临时本地 HTTP 服务并在结束时关闭。", "",
              "```powershell", "node tests/validate_v17x_bgm_offline_dsp.mjs --scenes 'sanctuary,combat,boss_calm,boss_rage' --sample-rate 48000", "```", "",
              "以下两条命令相互独立。`--baseline` 只生成 P0–P2 的 metrics_baseline.json。`--quick` 需要完整的 metrics.json 和未变化的输入，复用 P0–P2、IR、单轨、P4 和压力测量。Chrome 重新渲染四个 P3 并重测混音，另从实际 Demo layered 正常入口重渲 Sanctuary，与固定 P3 对比积分响度及五频段，限值分别为 0.7 LU 和 0.3 dB。结果单独写入 metrics_quick.json，不覆盖完整报告。", "",
              "```powershell", "& 'C:\\Users\\Administrator\\AppData\\Local\\Python\\pythoncore-3.14-64\\python.exe' -B tests/bgm_offline_dsp.py --baseline", "node tests/validate_v17x_bgm_offline_dsp.mjs --quick", "```", "",
              "现有旧基线已捕获，不要重新执行 `--capture-legacy`。试听页面为 [音乐试听工作台](dark_alchemy_music_layer_demo.html)，本地服务可用时也可访问 `http://localhost:3002/docs/architecture/music_processing/dark_alchemy_music_layer_demo.html`。", ""]
    return "\n".join(lines)


def quick_inputs():
    """Only a complete, unchanged capture can supply the non-P3 measurements."""
    cache = json.loads(METRICS.read_text(encoding="utf-8"))
    meta = cache["_meta"]
    if meta["analysis_version"] != VERSION or meta["mode"] != "full" or cache["_errors"]:
        raise ValueError("quick verification requires an error-free full metrics.json")
    sources = []
    for scene in SCENES:
        data = cache[scene]
        sources.extend(data[key]["source"] for key in ("P0", "P1", "P2", "P3", "IR"))
        sources.extend(voice["source"] for voice in data["solo"].values())
    sources.extend(cache["_p4"][kind]["source"] for kind in ("default", "max"))
    sources.extend(cache["_stress"][key] for key in ("sfx_source", "bgm_source"))
    for source in sources:
        if fingerprint(ROOT / source["path"]) != source:
            raise ValueError(f"stale full measurement: {source['path']}")
    for scene in SCENES:
        for band in cache[scene]["IR"]["bands"].values():
            for channel in band["channels"]:
                if channel.get("status") == "PASS" and channel.get("fitted_span_db", 0) < 20:
                    channel["status"] = "FAIL"
    print(f"Verified {len(sources)} full inputs from {meta['utc']}. "
          "Reusing P0-P2. Re-analyzing all four P3 mixes.")
    return cache


def compare_demo_sanctuary(fixed, directory=AUDIO):
    path = directory / "sanctuary_quick_demo.wav"
    data = read_wave(path)
    start, count = fixed["window_start_sample"], fixed["window_samples_per_channel"]
    if len(data) < start + count or len(data) != fixed["input_samples_per_channel"]:
        raise ValueError("Demo and fixed Sanctuary captures have different duration")
    body = data[start:start + count]
    demo_lufs = loudness(body)["lufs"]
    demo_bands = spectrum(body)
    lufs_delta = demo_lufs - fixed["lufs"]
    band_deltas = {}
    for name in BAND_NAMES:
        reference, actual = fixed["bands"][name], demo_bands[name]
        if reference <= 0 or actual <= 0:
            raise ValueError(f"Demo comparison has no energy in {name}")
        band_deltas[name] = db10(actual / reference)
    status = combine([leq(abs(lufs_delta), 0.7),
                      *[leq(abs(value), 0.3) for value in band_deltas.values()]])
    return {"status": status, "source": fingerprint(path), "fixed_source": fixed["source"],
            "window_start_sample": start, "window_samples_per_channel": count,
            "demo_lufs": demo_lufs, "fixed_lufs": fixed["lufs"], "delta_lu": lufs_delta,
            "band_delta_db": band_deltas, "limits": {"lufs_lu": 0.7, "band_db": 0.3}}


def compare_v2_takes(directory, result):
    """Spec v2 §2.5. No alignment, gain matching or averaging across scenes."""
    receipt = json.loads((directory / "v2_render.json").read_bytes())
    signature = receipt["signature"]
    settings = signature["settings"]
    if ([s["scene"] for s in settings] != list(SCENES)
            or any(s["textureVersion"] != 2 or s["rate"] != RATE for s in settings)):
        raise ValueError("incomplete v2 render settings")
    prior = receipt["reference"]
    if prior:
        if not prior.startswith("v2_quick_") or not prior[9:].isdigit() or prior >= directory.name:
            raise ValueError("expected an earlier independent v2 capture")
        folder = AUDIO / prior
        other = json.loads((folder / "v2_render.json").read_bytes())
        if other["signature"] != signature:
            raise ValueError("v2 capture settings or production inputs differ")
    else:
        folder, other = directory, receipt
    outcomes = {}
    for scene in SCENES:
        metrics = result[scene]["P3"]
        start = metrics["window_start_sample"]
        end = start + metrics["window_samples_per_channel"]
        name = scene + "_quick_P3"
        ref_name = name if prior else "reference_" + name
        bodies = []
        for path, capture in [(folder / (ref_name + ".wav"), other), (directory / (name + ".wav"), receipt)]:
            if hashlib.sha256(path.read_bytes()).hexdigest() != capture["hashes"][path.stem]:
                raise ValueError(f"capture changed: {path}")
            audio = read_wave(path)
            if len(audio) != metrics["input_samples_per_channel"] or not 0 <= start < end <= len(audio):
                raise ValueError(f"invalid v2 window: {path}")
            bodies.append(audio[start:end])
        a, b = bodies
        diff = np.abs(a - b)
        frame, channel = np.unravel_index(diff.argmax(), diff.shape)
        maximum = float(diff[frame, channel])
        correlation = float(np.corrcoef(a.ravel(), b.ravel())[0, 1])
        delta = abs(loudness(a)["lufs"] - loudness(b)["lufs"])
        if not all(map(math.isfinite, [maximum, correlation, delta])):
            raise ValueError(f"non-finite v2 comparison: {scene}")
        passed = maximum <= 0.02 and correlation >= 0.9999 and delta <= 0.05
        outcomes[scene] = dict(status="PASS" if passed else "FAIL", max_difference=maximum,
                               correlation=correlation, delta_lu=delta, peak_frame=start + int(frame),
                               channel=int(channel), start=start, frames=end-start)
        print("v2 replay", scene, outcomes[scene], flush=True)
    return dict(reference=prior or "second Chrome / reference_*", scenes=outcomes,
                status=combine([v["status"] for v in outcomes.values()]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--baseline", action="store_true", help="measure P0–P2 only")
    modes.add_argument("--quick", action="store_true", help="verify full inputs and remeasure the four quick P3 mixes")
    parser.add_argument("--quick-dir", help="isolated v2 capture with new solo, IR, P4 and SFX inputs")
    args = parser.parse_args()
    if args.quick_dir and (not args.quick or not args.quick_dir.startswith("v2_quick_")
                           or not args.quick_dir[9:].isdigit()):
        parser.error("expected --quick --quick-dir v2_quick_<timestamp>")
    directory = AUDIO / args.quick_dir if args.quick_dir else AUDIO
    refresh_aux = bool(args.quick_dir) or not (args.quick or args.baseline)
    mode = "baseline" if args.baseline else "quick" if args.quick else "full"
    if not FFMPEG.is_file() or not FFPROBE.is_file():
        raise FileNotFoundError("the explicitly specified ffmpeg/ffprobe executable is missing")
    AUDIO.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((ROOT / "assets" / "audio" / "manifest.json").read_text(encoding="utf-8"))
    result = quick_inputs() if args.quick else {scene: {} for scene in SCENES}
    prior_time = result.get("_meta", {}).get("utc")
    result["_meta"] = {"analysis_version": VERSION, "mode": mode,
                       "utc": datetime.now(timezone.utc).isoformat(), "sample_rate": RATE,
                       "ffmpeg": str(FFMPEG), "ffprobe": str(FFPROBE)}
    if args.quick:
        result["_meta"]["full_inputs_utc"] = prior_time
    result["_legacy_test_evidence"] = legacy_test_evidence()
    problems = []
    for scene in SCENES:
        bpm = manifest["stems"][scene]["bpm"]
        positions = ("P0", "P1", "P2") if args.baseline else ("P3",) if args.quick else ("P0", "P1", "P2", "P3")
        for position in positions:
            path = ROOT / manifest["stems"][scene]["url"] if position == "P0" else AUDIO / f"{scene}_{position}.wav"
            if args.quick:
                path = directory / f"{scene}_quick_P3.wav"
            try:
                if position == "P0":
                    data, probe = decode_mp3(path)
                else:
                    data, probe = read_wave(path), None
                if args.quick:
                    # Require exact agreement between the published measurement
                    # and its own file. A new Chrome render is a separate take,
                    # not a bitwise identity check on a Web Audio implementation.
                    original_path = AUDIO / f"{scene}_P3.wav"
                    original = read_wave(original_path)
                    if analyze(original, original_path, scene, "P3", bpm, 0.08) != result[scene]["P3"]:
                        raise ValueError(f"{scene}: full P3 WAV does not reproduce its reported measurements")
                    if data.shape != original.shape:
                        raise ValueError(f"{scene}: changed P3 channel or sample count")
                    residual = data - original
                    result[scene]["quick_replay"] = {
                        "original_metrics_exact": True,
                        "identical_pcm": bool(np.array_equal(data, original)),
                        "max_difference": float(np.max(np.abs(residual))),
                        "rms_difference": float(np.sqrt(np.mean(residual ** 2))),
                    }
                    print(f"{scene}: {result[scene]['quick_replay']}")
                result[scene][position] = analyze(data, path, scene, position, bpm, 0 if position == "P0" else 0.08, probe)
            except (OSError, ValueError, subprocess.CalledProcessError) as exc:
                result[scene][position] = {"error": str(exc), "input_status": "FAIL" if path.exists() else "INSUFFICIENT"}
                problems.append(f"{scene} {position}: {exc}")
        if refresh_aux:
            try:
                result[scene]["IR"] = ir_metrics(directory / f"{scene}_IR.wav", scene)
            except (OSError, ValueError) as exc:
                result[scene]["IR"] = {"error": str(exc)}
                problems.append(f"{scene} IR: {exc}")
            result[scene]["solo"] = {}
            for role in ROLES:
                if scene == "sanctuary" and role == "brass":
                    continue
                path = directory / f"{scene}_solo_{role}.wav"
                try:
                    selected = role == ("pluck" if scene == "sanctuary" else "perc")
                    result[scene]["solo"][role] = solo_metrics(path, role, bpm, selected)
                except (OSError, ValueError) as exc:
                    result[scene]["solo"][role] = {"error": str(exc), "input_status": "FAIL" if path.exists() else "INSUFFICIENT"}
                    problems.append(f"{scene} solo {role}: {exc}")

    midi = midi_reports()
    result["_midi_reports"] = midi
    result["_scene_gates"] = {scene: evaluate_scene(scene, result[scene], not args.baseline) for scene in SCENES}
    global_gates = {"G02": check(combine([item["status"] for item in midi.values()]), str(midi))}
    if not args.quick or refresh_aux:
        result["_p4"] = {}
    if refresh_aux:
        result.pop("_stress", None)
        for kind in ("default", "max"):
            path = directory / f"P4_{kind}.wav"
            try:
                data = read_wave(path)
                result["_p4"][kind] = {"source": fingerprint(path), "sample_rate": RATE,
                                        "samples_per_channel": len(data), **peak_stats(data)}
            except (OSError, ValueError) as exc:
                result["_p4"][kind] = {"error": str(exc)}
                problems.append(f"P4 {kind}: {exc}")
        try:
            result["_stress"] = stress_metrics(directory)
        except (OSError, ValueError) as exc:
            result["_stress"] = {"error": str(exc)}
            problems.append(f"stress: {exc}")
    elif args.baseline:
        result.pop("_stress", None)
    p4 = result["_p4"]
    p4_peaks = [p4.get(kind, {}).get("true_peak_dbtp") for kind in ("default", "max")]
    peak_checks = [leq(x, -1) for x in p4_peaks]
    global_gates["G13"] = check(combine(peak_checks), f"P4 default/max {p4_peaks} dBTP; P3 shown per scene")
    counts = [p4.get(kind, {}).get("clip_samples") for kind in ("default", "max")]
    global_gates["G14"] = check(combine(["INSUFFICIENT" if n is None else "PASS" if n == 0 else "FAIL" for n in counts]), f"P4 default/max clipped channel-samples {counts}; P3 shown per scene")
    stress = result.get("_stress", {})
    ratio = stress.get("sfx_over_bgm_db")
    global_gates["G21"] = check("INSUFFICIENT" if ratio is None else "PASS" if ratio >= 3 else "FAIL", f"critical SFX/BGM {fmt(ratio)} dB; threshold +3 dB")
    result["_global_gates"] = global_gates
    if args.quick_dir:
        try:
            replay = compare_v2_takes(directory, result)
            result["_v2_replay"] = replay
            if replay["status"] != "PASS":
                problems.append("v2 replay outside Spec §2.5")
        except (OSError, ValueError, KeyError) as exc:
            result["_v2_replay"] = {"status": "INSUFFICIENT", "error": str(exc)}
            problems.append(f"v2 replay: {exc}")
        # These use actual planner notes, not the neutral single-recipe fixtures.
        # Keep them separate so the historical 60 gates never change denominator.
        result["_tx16_solos"] = {}
        reference = result["combat"]["P3"]
        start = reference["window_start_sample"]
        end = start + reference["window_samples_per_channel"]
        for role in ("counterA", "counterB", "celloBow", "violaInner", "ostinato", "metalSync"):
            audio = read_wave(directory / f"texture_{role}.wav")[start:end]
            measured = stereo(audio)
            loss = measured["mono_loss_db"]["250-4000"]
            ok = measured["valid_window_count"] > 0 and loss is not None and loss <= 3
            result["_tx16_solos"][role] = check("PASS" if ok else "FAIL",
                f"fold {fmt(loss)} dB; {measured['valid_window_count']} valid windows")
            print("TX16", role, result["_tx16_solos"][role], flush=True)
            if not ok:
                problems.append(f"TX16 {role}: missing signal or fold loss above 3 dB")
    if args.quick:
        try:
            result["_demo_comparison"] = compare_demo_sanctuary(result["sanctuary"]["P3"], directory)
            print(f"Demo Sanctuary vs fixed P3: {result['_demo_comparison']}", flush=True)
        except (OSError, KeyError, ValueError) as exc:
            result["_demo_comparison"] = {"status": "FAIL", "error": str(exc)}
            problems.append(f"Demo Sanctuary: {exc}")
    result["_errors"] = problems
    output = METRICS if mode == "full" else directory / f"metrics_{mode}.json"
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    if mode == "full":
        previous = REPORT.read_text(encoding="utf-8") if REPORT.exists() else ""
        tail_start = previous.find("## 快速复核记录")
        if tail_start < 0:
            tail_start = previous.find("## 浏览器与压测结论")
        tail = previous[tail_start:] if tail_start >= 0 else ""
        REPORT.write_text(make_report(result, mode).rstrip() + "\n\n" + tail, encoding="utf-8")
    for scene in SCENES:
        p1, p3 = result[scene].get("P1", {}), result[scene].get("P3", {})
        delta = p3.get("lufs", 0) - p1.get("lufs", 0) if "lufs" in p1 and "lufs" in p3 else None
        failures = [f"{name}={gate['status']}({gate['detail']})" for name, gate in result["_scene_gates"][scene].items() if gate["status"] != "PASS"]
        print(f"{scene}: P1 {fmt(p1.get('lufs'))} LUFS P3 {fmt(p3.get('lufs'))} LUFS Δ {fmt(delta)} LU | {'; '.join(failures) or 'PASS'}", flush=True)
    for problem in problems:
        print(problem, file=sys.stderr)
    if mode == "baseline":
        return 1 if problems or global_gates["G02"]["status"] != "PASS" else 0
    relevant = [item["status"] for gates in result["_scene_gates"].values() for item in gates.values()]
    relevant += [item["status"] for item in global_gates.values()]
    if args.quick_dir:
        print(f"v2 DSP {relevant.count('PASS')}/{len(relevant)} | {global_gates['G21']} | {output}", flush=True)
    if args.quick:
        relevant.append(result["_demo_comparison"]["status"])
    return 1 if problems or combine(relevant) != "PASS" else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
        print(f"offline DSP: {error}", file=sys.stderr)
        sys.exit(2)
