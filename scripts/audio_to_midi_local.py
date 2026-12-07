#!/usr/bin/env python3
"""
scripts/audio_to_midi_local.py — Local Audio -> Stems / Multi-track SMF Type-1 MIDI Transcriber.

Engine priority:
  1. Auto-detects optional AI backends (`demucs` + `basic_pitch` or `basic_pitch` alone) when `--backend auto|ai`.
  2. Automatically falls back to the built-in zero-extra-dependency DSP engine (`local_stft_hpss`) powered solely
     by `numpy`, `scipy`, and `soundfile`, separating any audio track into 3 clean MIDI tracks:
       - Track 1: `Bass` (MIDI ch 0, Contrabass / low fundamental tracker)
       - Track 2: `Harmony` (MIDI ch 1, Harpsichord / polyphonic harmonic peak tracker with overtone suppression)
       - Track 3: `Percussion` (MIDI ch 9, GM Kick/Snare/Hi-Hat 3-band percussive onset detector)

Audio format support:
  - Native `.wav` (and any format supported by local `soundfile` / libsndfile build).
  - For `.mp3` / `.ogg` / `.m4a` / `.webm`: automatically invokes `ffmpeg` to transcode if `soundfile` cannot
    decode directly, or emits a clear actionable diagnostic if `ffmpeg` is not installed.

Guarantees:
  - Produces strictly spec-compliant SMF Type-1 (PPQ=480) files that pass `scripts/midi_mine.py --strict`
    with 100% zero-truncation integrity.

Usage:
  python scripts/audio_to_midi_local.py track.wav --out track.mid --json
  python scripts/audio_to_midi_local.py track.wav --out-dir ./out --export-stems ./stems
  python scripts/audio_to_midi_local.py track.mp3 --bpm 96 --backend auto --json
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
import soundfile as sf
from scipy import ndimage, signal

PPQ_DEFAULT = 480
WORK_SR = 22050


def _ensure_utf8_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


def detect_capabilities() -> Dict[str, Any]:
    """Probe optional external audio/AI tools installed in the current environment."""
    has_basic_pitch_mod = importlib.util.find_spec("basic_pitch") is not None
    has_basic_pitch_cli = shutil.which("basic-pitch") is not None
    has_demucs_mod = importlib.util.find_spec("demucs") is not None
    has_demucs_cli = shutil.which("demucs") is not None
    ffmpeg_path = shutil.which("ffmpeg")
    sf_formats = sorted(sf.available_formats().keys())
    return {
        "basic_pitch": bool(has_basic_pitch_mod or has_basic_pitch_cli),
        "demucs": bool(has_demucs_mod or has_demucs_cli),
        "ffmpeg": bool(ffmpeg_path),
        "ffmpeg_path": ffmpeg_path,
        "soundfile_formats": sf_formats,
    }


def load_audio_mono(
    input_path: Path, capabilities: Dict[str, Any]
) -> Tuple[np.ndarray, int, str, List[str]]:
    """
    Load audio as float64 mono array.
    Uses native soundfile first; falls back to ffmpeg transcode for .mp3/.ogg/.m4a/.webm when needed.
    """
    ext = input_path.suffix.lower()
    notices: List[str] = []

    if ext in (".mp3", ".ogg", ".opus", ".m4a", ".webm") and not capabilities["ffmpeg"]:
        notices.append(
            f"检测到压缩格式 {ext} 且未安装 ffmpeg；将优先尝试本地 soundfile 解码，若解码失败请安装 ffmpeg 或转为 .wav。"
        )

    sf_error: Optional[Exception] = None
    try:
        data, sr = sf.read(str(input_path), dtype="float64", always_2d=True)
        mono = np.mean(data, axis=1)
        return mono, int(sr), "soundfile_native", notices
    except Exception as exc:
        sf_error = exc

    ffmpeg_path = capabilities.get("ffmpeg_path")
    if ffmpeg_path:
        with tempfile.TemporaryDirectory(prefix="ea_ffmpeg_") as tmp_dir:
            tmp_wav = Path(tmp_dir) / "decoded.wav"
            cmd = [
                ffmpeg_path,
                "-y",
                "-v",
                "error",
                "-i",
                str(input_path),
                "-ac",
                "1",
                "-ar",
                "44100",
                "-c:a",
                "pcm_s16le",
                str(tmp_wav),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True)
            if proc.returncode != 0 or not tmp_wav.exists():
                raise RuntimeError(
                    f"ffmpeg 转码失败 ({input_path.name}): {proc.stderr.strip() or f'exit {proc.returncode}'}"
                )
            data, sr = sf.read(str(tmp_wav), dtype="float64", always_2d=True)
            mono = np.mean(data, axis=1)
            notices.append(f"已通过 ffmpeg 自动转码 {ext} -> PCM WAV 进行本地分析。")
            return mono, int(sr), "ffmpeg_transcode", notices

    raise RuntimeError(
        f"无法解码音频文件 '{input_path.name}' ({ext})：soundfile 报错 ({sf_error})，"
        f"且本机未检测到 ffmpeg。请安装 ffmpeg 并加入 PATH（支持 .mp3/.ogg/.m4a/.webm 自动转码），"
        f"或先将音频转换为标准 .wav (PCM 16/24-bit) 后再运行。"
    )


def _resample_audio(y: np.ndarray, orig_sr: int, target_sr: int) -> Tuple[np.ndarray, int]:
    if orig_sr == target_sr or len(y) == 0:
        return y, orig_sr
    ratio = Fraction(target_sr, orig_sr).limit_denominator(500)
    resampled = signal.resample_poly(y, ratio.numerator, ratio.denominator)
    return np.asarray(resampled, dtype=np.float64), target_sr


def _compute_hpss(
    y: np.ndarray, sr: int, n_fft: int = 4096, hop: int = 512
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Compute STFT and Fitzgerald soft-mask Harmonic-Percussive Source Separation."""
    freqs, times, Zxx = signal.stft(
        y,
        fs=sr,
        window="hann",
        nperseg=n_fft,
        noverlap=n_fft - hop,
        boundary="zeros",
        padded=True,
    )
    S = np.abs(Zxx)
    n_frames = S.shape[1]
    kern_t = min(15, max(3, (n_frames // 4) | 1))
    kern_f = 15

    H = ndimage.median_filter(S, size=(1, kern_t))
    P = ndimage.median_filter(S, size=(kern_f, 1))
    eps = 1e-12
    H2 = H * H
    P2 = P * P
    denom = H2 + P2 + eps
    M_h = H2 / denom
    M_p = P2 / denom
    return freqs, times, Zxx, S, M_h, M_p


def _export_audio_stems(
    Zxx: np.ndarray,
    freqs: np.ndarray,
    M_h: np.ndarray,
    M_p: np.ndarray,
    sr: int,
    n_fft: int,
    hop: int,
    stem_dir: Path,
    base_name: str,
) -> Dict[str, str]:
    """Reconstruct and export separated bass/harmony/percussion WAV stems via inverse STFT."""
    stem_dir.mkdir(parents=True, exist_ok=True)
    # Smooth crossover between bass and harmony centered at 220 Hz
    bass_weight = 1.0 / (1.0 + np.exp((freqs - 220.0) / 22.0))
    bass_weight = bass_weight[:, np.newaxis]
    harm_weight = 1.0 - bass_weight

    stems_spec = {
        "bass": Zxx * M_h * bass_weight,
        "harmony": Zxx * M_h * harm_weight,
        "percussion": Zxx * M_p,
    }
    exported: Dict[str, str] = {}
    for role, Z_part in stems_spec.items():
        _, audio_out = signal.istft(
            Z_part,
            fs=sr,
            window="hann",
            nperseg=n_fft,
            noverlap=n_fft - hop,
            boundary=True,
        )
        peak = float(np.max(np.abs(audio_out))) if len(audio_out) else 0.0
        if peak > 0.98:
            audio_out = audio_out * (0.95 / peak)
        out_wav = stem_dir / f"{base_name}_{role}.wav"
        sf.write(str(out_wav), audio_out, sr, subtype="PCM_16")
        exported[role] = str(out_wav)
    return exported


def _norm_flux(x: np.ndarray) -> np.ndarray:
    std = float(np.std(x))
    if std < 1e-12:
        return np.zeros_like(x)
    return x / std


def estimate_bpm(
    S: np.ndarray,
    S_harm: np.ndarray,
    S_perc: np.ndarray,
    freqs: np.ndarray,
    sr: int,
    hop: int,
    min_bpm: float = 68.0,
    max_bpm: float = 180.0,
) -> float:
    """Estimate tempo (BPM) via multi-band onset flux + harmonic-reinforced autocorrelation."""
    n_frames = S.shape[1]
    fps = float(sr) / float(hop)
    if n_frames < int(fps * 1.5):
        return 120.0

    # Percussive broadband flux
    log_p = np.log1p(25.0 * S_perc)
    flux_p = np.maximum(0.0, np.diff(log_p, axis=1)).sum(axis=0)

    # Low-end pulse flux (35..260 Hz)
    low_mask = (freqs >= 35.0) & (freqs <= 260.0)
    log_low = np.log1p(25.0 * S[low_mask, :])
    flux_low = np.maximum(0.0, np.diff(log_low, axis=1)).sum(axis=0)

    # Harmonic attack flux
    log_h = np.log1p(25.0 * S_harm)
    flux_h = np.maximum(0.0, np.diff(log_h, axis=1)).sum(axis=0)

    env = 0.55 * _norm_flux(flux_p) + 0.30 * _norm_flux(flux_low) + 0.15 * _norm_flux(flux_h)
    local_mean = ndimage.uniform_filter1d(env, size=max(5, int(round(0.35 * fps))))
    env = np.maximum(0.0, env - local_mean)

    if float(np.max(env)) < 1e-9:
        return 120.0

    ac_full = np.correlate(env, env, mode="full")
    ac = ac_full[len(env) - 1 :]
    if ac[0] <= 1e-12:
        return 120.0
    ac = ac / ac[0]

    min_lag = max(2, int(math.floor(60.0 * fps / max_bpm)))
    max_lag = min(len(ac) - 2, int(math.ceil(60.0 * fps / min_bpm)))
    if max_lag <= min_lag:
        return 120.0

    best_lag = min_lag
    best_score = -1.0
    for lag in range(min_lag, max_lag + 1):
        c1 = float(ac[lag])
        c2 = float(ac[2 * lag]) if 2 * lag < len(ac) else 0.0
        c3 = float(ac[3 * lag]) if 3 * lag < len(ac) else 0.0
        # Slight penalty on half-lag sub-beats if fundamental lag is stronger
        cand_bpm = 60.0 * fps / float(lag)
        # Gentle musical prior centered at 118 BPM (covers 80..165 smoothly)
        prior = math.exp(-0.5 * (math.log2(cand_bpm / 118.0) / 0.85) ** 2)
        score = (c1 + 0.50 * c2 + 0.25 * c3) * (0.88 + 0.12 * prior)
        if score > best_score:
            best_score = score
            best_lag = lag

    if best_score <= 0.02:
        return 120.0

    # Parabolic peak refinement on raw autocorrelation around best_lag
    lag_exact = float(best_lag)
    if 1 <= best_lag < len(ac) - 1:
        y0, y1, y2 = float(ac[best_lag - 1]), float(ac[best_lag]), float(ac[best_lag + 1])
        denom = (y0 - 2.0 * y1 + y2)
        if abs(denom) > 1e-12 and y1 >= y0 and y1 >= y2:
            delta = 0.5 * (y0 - y2) / denom
            lag_exact += max(-0.5, min(0.5, delta))

    bpm = 60.0 * fps / lag_exact
    # Snap within ±0.35 BPM of an integer BPM (common DAW/Suno quantized tempos)
    nearest_int = round(bpm)
    if abs(bpm - nearest_int) <= 0.35:
        bpm = float(nearest_int)
    return round(float(bpm), 2)


def _extract_harmonic_pitched_tracks(
    y: np.ndarray,
    sr: int,
    M_h_base: np.ndarray,
    n_fft_win: int = 4096,
    n_fft_pad: int = 8192,
    hop: int = 512,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Extract `bass` (monophonic lowest strong fundamental in E1..D3) and
    `harmony` (polyphonic pitch tracker in G2..C7 with integer-harmonic suppression)
    from zero-padded high-resolution harmonic STFT.
    """
    freqs_hr, times_hr, Z_hr = signal.stft(
        y,
        fs=sr,
        window="hann",
        nperseg=n_fft_win,
        noverlap=n_fft_win - hop,
        nfft=n_fft_pad,
        boundary="zeros",
        padded=True,
    )
    S_hr = np.abs(Z_hr)
    n_bins_hr, n_frames = S_hr.shape
    frame_sec = float(hop) / float(sr)
    df = float(sr) / float(n_fft_pad)

    # Upsample HPSS harmonic mask along frequency axis to match n_fft_pad bins
    base_bins = M_h_base.shape[0]
    if M_h_base.shape[1] == n_frames:
        x_old = np.linspace(0.0, 1.0, base_bins)
        x_new = np.linspace(0.0, 1.0, n_bins_hr)
        idx_float = x_new * (base_bins - 1)
        idx_lo = np.floor(idx_float).astype(int)
        idx_hi = np.minimum(base_bins - 1, idx_lo + 1)
        frac = (idx_float - idx_lo)[:, np.newaxis]
        M_h_hr = M_h_base[idx_lo, :] * (1.0 - frac) + M_h_base[idx_hi, :] * frac
    else:
        M_h_hr = np.ones_like(S_hr)

    S_h = S_hr * M_h_hr
    global_max = float(np.max(S_h)) if S_h.size else 0.0
    if global_max <= 1e-9:
        return [], []

    # Band boundaries
    min_bin = max(2, int(math.floor(38.0 / df)))
    max_bin = min(n_bins_hr - 2, int(math.ceil(2600.0 / df)))

    bass_amp = np.zeros((128, n_frames), dtype=np.float64)
    harm_amp = np.zeros((128, n_frames), dtype=np.float64)

    # Global adaptive noise floor
    noise_floor = max(global_max * 0.025, float(np.percentile(S_h[min_bin:max_bin, :], 85)) * 1.2)

    for t in range(n_frames):
        col = S_h[:, t]
        sub = col[min_bin:max_bin]
        frame_peak = float(np.max(sub)) if sub.size else 0.0
        if frame_peak < noise_floor:
            continue
        frame_thresh = max(noise_floor, frame_peak * 0.09)

        # Local maxima along frequency axis
        local_max = (
            (sub >= col[min_bin - 1 : max_bin - 1])
            & (sub >= col[min_bin + 1 : max_bin + 1])
            & (sub >= frame_thresh)
        )
        peak_rel_indices = np.flatnonzero(local_max)
        if peak_rel_indices.size == 0:
            continue

        peaks_by_midi: Dict[int, float] = {}
        for rel_k in peak_rel_indices:
            k = int(rel_k) + min_bin
            a0 = max(1e-12, float(col[k - 1]))
            a1 = max(1e-12, float(col[k]))
            a2 = max(1e-12, float(col[k + 1]))
            l0, l1, l2 = math.log(a0), math.log(a1), math.log(a2)
            denom = l0 - 2.0 * l1 + l2
            delta = 0.0
            if abs(denom) > 1e-12:
                delta = max(-0.5, min(0.5, 0.5 * (l0 - l2) / denom))
            freq = (k + delta) * df
            if freq < 38.0 or freq > 2600.0:
                continue
            midi_exact = 69.0 + 12.0 * math.log2(freq / 440.0)
            midi_int = int(round(midi_exact))
            if abs(midi_exact - midi_int) > 0.42 or not (28 <= midi_int <= 96):
                continue
            if a1 > peaks_by_midi.get(midi_int, 0.0):
                peaks_by_midi[midi_int] = a1

        if not peaks_by_midi:
            continue

        # Suppress pure integer overtones (+12, +19, +24, +28, +31) when strictly weaker than lower fundamental
        harmonic_offsets = (12, 19, 24, 28, 31)
        cleaned_peaks: Dict[int, float] = {}
        for m in sorted(peaks_by_midi.keys()):
            amp_m = peaks_by_midi[m]
            is_overtone = False
            for offset in harmonic_offsets:
                fund = m - offset
                if fund in cleaned_peaks:
                    # Fundamental exists; suppress if peak looks like natural harmonic decay
                    ratio_limit = 0.58 if offset == 12 else (0.45 if offset == 19 else 0.35)
                    if amp_m < cleaned_peaks[fund] * ratio_limit:
                        is_overtone = True
                        break
            if not is_overtone:
                cleaned_peaks[m] = amp_m

        # Select monophonic Bass from low range (MIDI 28..48, ~41..131 Hz)
        bass_cands = [(m, a) for m, a in cleaned_peaks.items() if 28 <= m <= 48]
        picked_bass: Optional[int] = None
        if bass_cands:
            max_bass_a = max(a for _, a in bass_cands)
            # Pick lowest strong fundamental (>= 40% of strongest low candidate)
            strong_low = sorted([(m, a) for m, a in bass_cands if a >= max_bass_a * 0.40], key=lambda x: x[0])
            if strong_low:
                picked_bass, b_amp = strong_low[0]
                bass_amp[picked_bass, t] = b_amp

        # Polyphonic Harmony from remaining peaks (MIDI 43..96), up to 4 simultaneous voices
        harm_cands = [
            (m, a)
            for m, a in cleaned_peaks.items()
            if 43 <= m <= 96 and m != picked_bass
        ]
        if harm_cands:
            harm_cands.sort(key=lambda x: x[1], reverse=True)
            top_h_amp = harm_cands[0][1]
            for m, a in harm_cands[:4]:
                if a >= top_h_amp * 0.22:
                    harm_amp[m, t] = a

    bass_notes = _matrix_to_notes(bass_amp, frame_sec, min_dur_sec=0.055, retrigger_ratio=1.65)
    harm_notes = _matrix_to_notes(harm_amp, frame_sec, min_dur_sec=0.055, retrigger_ratio=1.70)
    return bass_notes, harm_notes


def _matrix_to_notes(
    amp_mat: np.ndarray,
    frame_sec: float,
    min_dur_sec: float = 0.055,
    retrigger_ratio: float = 1.7,
) -> List[Dict[str, Any]]:
    """Segment per-pitch amplitude matrix into discrete MIDI note events with onset re-triggering."""
    n_pitches, n_frames = amp_mat.shape
    nonzero = amp_mat[amp_mat > 0]
    if nonzero.size == 0:
        return []

    ref_amp = float(np.percentile(nonzero, 95))
    if ref_amp <= 1e-12:
        return []

    min_frames = max(2, int(round(min_dur_sec / frame_sec)))
    notes: List[Dict[str, Any]] = []

    for pitch in range(n_pitches):
        row = amp_mat[pitch, :].copy()
        if not np.any(row > 0):
            continue

        # Bridge isolated 1-frame dropouts
        for t in range(1, n_frames - 1):
            if row[t] == 0.0 and row[t - 1] > 0.0 and row[t + 1] > 0.0:
                row[t] = 0.5 * (row[t - 1] + row[t + 1])

        in_note = False
        start_f = 0
        peak_a = 0.0
        min_since_peak = 0.0

        def flush(end_f: int) -> None:
            nonlocal start_f, peak_a
            if end_f - start_f >= min_frames:
                norm = min(1.0, max(0.0, peak_a / ref_amp))
                vel = int(round(38 + (norm ** 0.7) * 82))
                vel = max(24, min(122, vel))
                notes.append({
                    "start_sec": start_f * frame_sec,
                    "end_sec": end_f * frame_sec,
                    "pitch": pitch,
                    "velocity": vel,
                })

        for t in range(n_frames):
            val = float(row[t])
            if val > 0.0:
                if not in_note:
                    in_note = True
                    start_f = t
                    peak_a = val
                    min_since_peak = val
                else:
                    # Re-trigger repeated note on sharp attack jump after decay dip
                    if (
                        t - start_f >= min_frames
                        and min_since_peak > 0.0
                        and val > min_since_peak * retrigger_ratio
                        and val > row[t - 1] * 1.35
                    ):
                        flush(t)
                        start_f = t
                        peak_a = val
                        min_since_peak = val
                    else:
                        if val > peak_a:
                            peak_a = val
                        if val < min_since_peak:
                            min_since_peak = val
            else:
                if in_note:
                    flush(t)
                    in_note = False

        if in_note:
            flush(n_frames)

    notes.sort(key=lambda n: (n["start_sec"], n["pitch"]))
    return notes


def _extract_percussion_notes(
    S: np.ndarray,
    S_perc: np.ndarray,
    freqs: np.ndarray,
    sr: int,
    hop: int,
) -> List[Dict[str, Any]]:
    """
    Detect percussive onsets in 3 frequency bands (Kick 36 / Snare 38 / Hi-Hat 42)
    from the HPSS percussive spectrogram.
    """
    n_frames = S_perc.shape[1]
    if n_frames < 4:
        return []
    frame_sec = float(hop) / float(sr)
    fps = 1.0 / frame_sec
    min_dist = max(3, int(round(0.075 * fps)))  # ~75 ms min inter-onset distance

    total_energy = float(np.sum(S * S)) + 1e-12
    perc_energy = float(np.sum(S_perc * S_perc))
    if perc_energy / total_energy < 0.002:
        # Purely sustained tonal audio with virtually zero percussive transients
        return []

    bands = [
        ("kick", 36, 35.0, 180.0, 2.2),
        ("snare", 38, 180.0, 2400.0, 2.6),
        ("hihat", 42, 2400.0, 10000.0, 2.4),
    ]

    notes: List[Dict[str, Any]] = []
    global_perc_max = float(np.max(S_perc)) + 1e-12

    for _name, gm_note, f_lo, f_hi, mad_k in bands:
        mask = (freqs >= f_lo) & (freqs <= f_hi)
        if not np.any(mask):
            continue
        band_p = S_perc[mask, :]
        band_peak = float(np.max(band_p))
        if band_peak < global_perc_max * 0.03:
            continue

        log_b = np.log1p(30.0 * band_p)
        flux = np.zeros(n_frames, dtype=np.float64)
        flux[1:] = np.maximum(0.0, np.diff(log_b, axis=1)).sum(axis=0)

        f_max = float(np.max(flux))
        if f_max <= 1e-6:
            continue

        # Local adaptive threshold (median + mad_k * MAD)
        win = max(7, int(round(0.6 * fps)) | 1)
        loc_med = ndimage.median_filter(flux, size=win)
        loc_mad = ndimage.median_filter(np.abs(flux - loc_med), size=win)
        global_floor = max(f_max * 0.14, float(np.percentile(flux, 85)) * 0.85)
        thresh_curve = np.maximum(global_floor, loc_med + mad_k * (loc_mad + 1e-6))

        peaks, _props = signal.find_peaks(
            flux,
            height=thresh_curve,
            prominence=f_max * 0.08,
            distance=min_dist,
        )

        # Also check frame 0/1 strong downbeat transient (common in synthesized loops starting right at t=0!)
        if flux[1] >= thresh_curve[1] and flux[1] >= f_max * 0.25:
            if len(peaks) == 0 or peaks[0] >= min_dist:
                peaks = np.insert(peaks, 0, 1)

        if len(peaks) == 0:
            continue

        ref_flux = float(np.percentile(flux[peaks], 95)) or f_max
        for pk in peaks:
            strength = min(1.0, max(0.0, float(flux[pk]) / max(1e-9, ref_flux)))
            vel = int(round(52 + (strength ** 0.75) * 70))
            vel = max(36, min(124, vel))
            # Frame 1 peak corresponds to attack right at t=0..frame_sec; snap near-zero to 0.0
            start_s = 0.0 if pk <= 1 else (pk - 0.5) * frame_sec
            notes.append({
                "start_sec": max(0.0, start_s),
                "end_sec": max(0.0, start_s) + 0.08,
                "pitch": gm_note,
                "velocity": vel,
            })

    notes.sort(key=lambda n: (n["start_sec"], n["pitch"]))
    return notes


def _encode_vlq(value: int) -> bytes:
    """Encode non-negative integer as SMF Variable-Length Quantity."""
    v = max(0, int(value))
    out = [v & 0x7F]
    v >>= 7
    while v > 0:
        out.append((v & 0x7F) | 0x80)
        v >>= 7
    out.reverse()
    return bytes(out)


def _make_meta_event(meta_type: int, payload: bytes) -> bytes:
    return bytes([0xFF, meta_type]) + _encode_vlq(len(payload)) + payload


def _build_track_chunk(events: List[Tuple[int, int, bytes]]) -> bytes:
    """
    Build a strictly spec-compliant MTrk chunk from (abs_tick, priority, raw_event_bytes).
    Guarantees non-negative delta times and mandatory End-of-Track (FF 2F 00).
    """
    events_sorted = sorted(events, key=lambda e: (e[0], e[1]))
    buf = bytearray()
    prev_tick = 0
    for tick, _prio, raw in events_sorted:
        t = max(prev_tick, int(tick))
        buf.extend(_encode_vlq(t - prev_tick))
        buf.extend(raw)
        prev_tick = t
    # End of Track
    buf.extend(_encode_vlq(0))
    buf.extend(b"\xFF\x2F\x00")
    return b"MTrk" + struct.pack(">I", len(buf)) + bytes(buf)


def build_smf_type1_bytes(
    bpm: float,
    bass_notes: Sequence[Dict[str, Any]],
    harmony_notes: Sequence[Dict[str, Any]],
    percussion_notes: Sequence[Dict[str, Any]],
    ppq: int = PPQ_DEFAULT,
    title: str = "LocalAudioToMidi",
) -> bytes:
    """Serialize Bass / Harmony / Percussion tracks into a zero-truncation SMF Format-1 byte stream."""
    safe_bpm = max(30.0, min(300.0, float(bpm)))
    us_per_quarter = int(round(60_000_000.0 / safe_bpm))
    sec_to_tick = lambda s: max(0, int(round(float(s) * (safe_bpm / 60.0) * ppq)))

    # Track 0: Conductor (title, 4/4 time signature, tempo)
    tempo_bytes = struct.pack(">I", us_per_quarter)[1:]  # 3-byte big-endian
    conductor_events: List[Tuple[int, int, bytes]] = [
        (0, 0, _make_meta_event(0x03, title.encode("utf-8")[:64])),
        (0, 1, _make_meta_event(0x58, bytes([4, 2, 24, 8]))),  # 4/4
        (0, 2, _make_meta_event(0x51, tempo_bytes)),
    ]

    def build_voice_events(
        track_name: str,
        channel: int,
        program: Optional[int],
        notes: Sequence[Dict[str, Any]],
    ) -> List[Tuple[int, int, bytes]]:
        evts: List[Tuple[int, int, bytes]] = [
            (0, 0, _make_meta_event(0x03, track_name.encode("utf-8"))),
        ]
        if program is not None:
            evts.append((0, 1, bytes([0xC0 | (channel & 0x0F), program & 0x7F])))
        for n in notes:
            st = sec_to_tick(n["start_sec"])
            et = max(st + max(1, ppq // 16), sec_to_tick(n["end_sec"]))
            pitch = max(0, min(127, int(n["pitch"])))
            vel = max(1, min(127, int(n["velocity"])))
            # Priority 2 = note_off before Priority 3 = note_on at identical tick
            evts.append((st, 3, bytes([0x90 | (channel & 0x0F), pitch, vel])))
            evts.append((et, 2, bytes([0x80 | (channel & 0x0F), pitch, 0])))
        return evts

    tracks = [
        _build_track_chunk(conductor_events),
        _build_track_chunk(build_voice_events("Bass", channel=0, program=43, notes=bass_notes)),
        _build_track_chunk(build_voice_events("Harmony", channel=1, program=6, notes=harmony_notes)),
        _build_track_chunk(build_voice_events("Percussion", channel=9, program=None, notes=percussion_notes)),
    ]

    header = b"MThd" + struct.pack(">IHHH", 6, 1, len(tracks), ppq)
    return header + b"".join(tracks)


def _try_ai_transcribe(
    input_path: Path,
    capabilities: Dict[str, Any],
    bpm_hint: Optional[float],
    perc_fallback_notes: Sequence[Dict[str, Any]],
    estimated_bpm: float,
) -> Optional[Tuple[bytes, str, Dict[str, int]]]:
    """
    Optional AI backend hook when `basic_pitch` (and optionally `demucs`) is installed.
    Returns (smf_bytes, backend_name, track_note_counts) or None if unavailable/failed.
    """
    if not capabilities.get("basic_pitch"):
        return None
    try:
        from basic_pitch.inference import predict  # type: ignore
    except Exception:
        return None

    try:
        bass_notes: List[Dict[str, Any]] = []
        harm_notes: List[Dict[str, Any]] = []
        backend_name = "basic_pitch"

        if capabilities.get("demucs"):
            with tempfile.TemporaryDirectory(prefix="ea_demucs_") as tmp_dir:
                cmd = [sys.executable, "-m", "demucs", "-o", tmp_dir, str(input_path)]
                proc = subprocess.run(cmd, capture_output=True, text=True)
                if proc.returncode == 0:
                    stem_root = next(Path(tmp_dir).rglob("bass.wav"), None)
                    if stem_root is not None:
                        stem_folder = stem_root.parent
                        backend_name = "demucs+basic_pitch"
                        for stem_name, target_list in (("bass.wav", bass_notes), ("other.wav", harm_notes)):
                            sp = stem_folder / stem_name
                            if sp.exists():
                                _, _, note_events = predict(str(sp))
                                for start_s, end_s, pitch, amp, _ in note_events:
                                    target_list.append({
                                        "start_sec": float(start_s),
                                        "end_sec": float(end_s),
                                        "pitch": int(pitch),
                                        "velocity": max(20, min(124, int(round(float(amp) * 127)))),
                                    })

        if backend_name == "basic_pitch":
            _, _, note_events = predict(str(input_path))
            for start_s, end_s, pitch, amp, _ in note_events:
                item = {
                    "start_sec": float(start_s),
                    "end_sec": float(end_s),
                    "pitch": int(pitch),
                    "velocity": max(20, min(124, int(round(float(amp) * 127)))),
                }
                if item["pitch"] <= 48:
                    bass_notes.append(item)
                else:
                    harm_notes.append(item)

        final_bpm = bpm_hint if bpm_hint is not None else estimated_bpm
        smf = build_smf_type1_bytes(
            bpm=final_bpm,
            bass_notes=bass_notes,
            harmony_notes=harm_notes,
            percussion_notes=perc_fallback_notes,
            title=input_path.stem,
        )
        return smf, backend_name, {
            "bass": len(bass_notes),
            "harmony": len(harm_notes),
            "percussion": len(perc_fallback_notes),
        }
    except Exception:
        return None


def transcribe_audio_to_midi(
    input_path: Path,
    output_midi: Path,
    bpm_override: Optional[float] = None,
    backend: str = "auto",
    export_stems_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Run full audio -> multi-track SMF Type-1 pipeline and return structured metadata."""
    capabilities = detect_capabilities()
    y_raw, orig_sr, decode_method, notices = load_audio_mono(input_path, capabilities)
    duration_sec = len(y_raw) / float(orig_sr) if orig_sr > 0 else 0.0
    input_sha1 = hashlib.sha1(input_path.read_bytes()).hexdigest()

    y_work, work_sr = _resample_audio(y_raw, orig_sr, WORK_SR)
    peak = float(np.max(np.abs(y_work))) if len(y_work) else 0.0

    exported_stems: Dict[str, str] = {}
    if peak < 1e-6:
        bpm_est = float(bpm_override or 120.0)
        bass_notes: List[Dict[str, Any]] = []
        harm_notes: List[Dict[str, Any]] = []
        perc_notes: List[Dict[str, Any]] = []
        smf_bytes = build_smf_type1_bytes(bpm_est, bass_notes, harm_notes, perc_notes, title=input_path.stem)
        used_backend = "local_stft_hpss"
        fallback_reason = "silent_input"
    else:
        y_norm = y_work / peak
        n_fft = 4096
        hop = 512
        freqs, _times, Zxx, S, M_h, M_p = _compute_hpss(y_norm, work_sr, n_fft=n_fft, hop=hop)
        S_harm = S * M_h
        S_perc = S * M_p

        if export_stems_dir is not None:
            exported_stems = _export_audio_stems(
                Zxx, freqs, M_h, M_p, work_sr, n_fft, hop, export_stems_dir, input_path.stem
            )

        bpm_auto = estimate_bpm(S, S_harm, S_perc, freqs, work_sr, hop)
        bpm_est = float(bpm_override) if bpm_override is not None else bpm_auto
        perc_notes = _extract_percussion_notes(S, S_perc, freqs, work_sr, hop)

        ai_result = None
        fallback_reason = None
        if backend in ("auto", "ai"):
            ai_result = _try_ai_transcribe(input_path, capabilities, bpm_override, perc_notes, bpm_est)
            if ai_result is None:
                if backend == "ai":
                    raise RuntimeError(
                        "指定了 --backend ai，但未检测到可用的 basic_pitch / demucs。请安装或改用 --backend auto / local。"
                    )
                fallback_reason = "basic_pitch_and_demucs_not_installed"

        if ai_result is not None:
            smf_bytes, used_backend, track_counts = ai_result
            bass_count = track_counts["bass"]
            harm_count = track_counts["harmony"]
            perc_count = track_counts["percussion"]
        else:
            used_backend = "local_stft_hpss"
            bass_notes, harm_notes = _extract_harmonic_pitched_tracks(
                y_norm, work_sr, M_h, n_fft_win=n_fft, n_fft_pad=8192, hop=hop
            )
            smf_bytes = build_smf_type1_bytes(
                bpm=bpm_est,
                bass_notes=bass_notes,
                harmony_notes=harm_notes,
                percussion_notes=perc_notes,
                title=input_path.stem,
            )
            bass_count = len(bass_notes)
            harm_count = len(harm_notes)
            perc_count = len(perc_notes)

    if peak < 1e-6:
        bass_count = harm_count = perc_count = 0

    output_midi.parent.mkdir(parents=True, exist_ok=True)
    output_midi.write_bytes(smf_bytes)
    midi_sha1 = hashlib.sha1(smf_bytes).hexdigest()

    # Self-verify generated MIDI against scripts/midi_mine.py truncation-safe parser
    self_check_ok = True
    self_check_issues: List[str] = []
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import midi_mine  # type: ignore

        parsed = midi_mine.parse_smf_bytes(smf_bytes, source_name=str(output_midi))
        self_check_ok = bool(parsed["integrity"]["ok"] and not parsed["integrity"]["truncated"])
        self_check_issues = list(parsed["integrity"]["issues"])
    except Exception as exc:
        self_check_ok = False
        self_check_issues = [f"self_check_import_error: {exc}"]

    if not self_check_ok:
        raise RuntimeError(f"Generated SMF failed zero-truncation self-check: {self_check_issues}")

    return {
        "schemaVersion": 1,
        "tool": "scripts/audio_to_midi_local.py",
        "input": str(input_path),
        "input_sha1": input_sha1,
        "output_midi": str(output_midi),
        "output_midi_sha1": midi_sha1,
        "output_midi_bytes": len(smf_bytes),
        "backend": used_backend,
        "fallback_reason": fallback_reason,
        "decode_method": decode_method,
        "capabilities": capabilities,
        "notices": notices,
        "audio": {
            "sample_rate": orig_sr,
            "work_sample_rate": work_sr,
            "duration_sec": round(duration_sec, 4),
            "peak_amplitude": round(peak, 6),
        },
        "estimated_bpm": bpm_est,
        "bpm_source": "override" if bpm_override is not None else "auto_autocorr",
        "smf": {
            "format": 1,
            "ppq": PPQ_DEFAULT,
            "tracks_count": 4,
            "self_check_zero_truncation": self_check_ok,
        },
        "tracks": {
            "bass": {"channel": 0, "note_count": bass_count},
            "harmony": {"channel": 1, "note_count": harm_count},
            "percussion": {"channel": 9, "note_count": perc_count},
        },
        "exported_stems": exported_stems,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    _ensure_utf8_stdio()
    parser = argparse.ArgumentParser(
        description="Local Audio -> Bass/Harmony/Percussion SMF Type-1 MIDI transcriber."
    )
    parser.add_argument("input", help="Input audio file (.wav, .ogg, .mp3, etc.).")
    parser.add_argument("--out", default=None, help="Output .mid file path.")
    parser.add_argument("--out-dir", default=None, help="Output directory when --out is omitted.")
    parser.add_argument("--bpm", type=float, default=None, help="Optional BPM override (default: auto-estimate).")
    parser.add_argument(
        "--backend",
        choices=("auto", "local", "ai"),
        default="auto",
        help="Transcription backend: auto (prefer basic_pitch/demucs else local STFT-HPSS), local, or ai.",
    )
    parser.add_argument(
        "--export-stems",
        default=None,
        help="Optional directory to also write separated bass/harmony/percussion .wav stems.",
    )
    parser.add_argument("--json", action="store_true", dest="as_json", help="Print structured JSON result to stdout.")
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if not input_path.is_file():
        print(f"[audio_to_midi_local] Error: input audio file not found: {input_path}", file=sys.stderr)
        return 1

    if args.out:
        out_midi = Path(args.out)
    else:
        out_dir = Path(args.out_dir) if args.out_dir else input_path.parent
        out_midi = out_dir / f"{input_path.stem}.mid"

    export_dir = Path(args.export_stems) if args.export_stems else None

    try:
        result = transcribe_audio_to_midi(
            input_path=input_path,
            output_midi=out_midi,
            bpm_override=args.bpm,
            backend=args.backend,
            export_stems_dir=export_dir,
        )
    except Exception as exc:
        print(f"[audio_to_midi_local] Error: {exc}", file=sys.stderr)
        return 1

    if args.as_json:
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        tr = result["tracks"]
        print(
            f"[audio_to_midi_local] OK ({result['backend']}) -> {result['output_midi']}\n"
            f"  Audio: {result['audio']['duration_sec']}s @ {result['audio']['sample_rate']}Hz ({result['decode_method']})\n"
            f"  BPM: {result['estimated_bpm']} ({result['bpm_source']}) | "
            f"Notes: bass={tr['bass']['note_count']}, harmony={tr['harmony']['note_count']}, "
            f"percussion={tr['percussion']['note_count']}\n"
            f"  SMF Type-1: {result['output_midi_bytes']} bytes, sha1={result['output_midi_sha1'][:10]}, 0-truncation verified"
        )
        for note in result["notices"]:
            print(f"  Notice: {note}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
