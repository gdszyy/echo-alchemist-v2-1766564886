#!/usr/bin/env python3
"""
Build loop-trimmed, sample-locked 4-stem OGG assets from Demucs htdemucs WAV outputs
and generate assets/audio/multi_stems/manifest.json.
"""
import hashlib
import json
import os
import subprocess
from pathlib import Path
import numpy as np
import soundfile as sf
import imageio_ffmpeg

REPO = Path(r"D:\_project\echo-alchemist-v2-1766564886")
WORK = REPO / "scratch" / "multi_stem_build"
DEMUCS_DIR = WORK / "demucs_out" / "htdemucs"
OUT_ROOT = REPO / "assets" / "audio" / "multi_stems"
TMP_WAV = WORK / "trimmed_wav"

TRACKS = [
    ("sanctuary", "bgm_sanctuary_dmin_96bpm", 96, 0.80, "圣所/工坊（96 BPM · D Minor）"),
    ("combat",    "bgm_combat_dmin_118bpm",  118, 0.84, "常规战斗（118 BPM · D Minor）"),
    ("boss_calm", "bgm_boss_calm_dmin_132bpm", 132, 0.86, "Boss 一阶段（132 BPM · D Minor）"),
    ("boss_rage", "bgm_boss_rage_dmin_144bpm", 144, 0.90, "Boss 狂暴（144 BPM · D Minor）"),
]
STEM_NAMES = ("drums", "bass", "vocals", "other")


def find_active_span(mix: np.ndarray, sr: int, bpm: float) -> tuple[int, int]:
    """
    Find tight musical start/end samples shared identically by all 4 stems:
    - Trim leading MP3 encoder silence (< -46 dBFS)
    - Trim trailing silence/decay (< -42 dBFS)
    - Snap length to an exact integer number of 4-beat bars (or 2-beat half-bars)
      so the WebAudio loop stays musically locked on beat!
    """
    mono = np.mean(np.abs(mix), axis=1)
    win = max(1, int(sr * 0.01))
    # Fast moving RMS envelope
    sq = mono * mono
    csum = np.cumsum(np.insert(sq, 0, 0.0))
    env = np.sqrt(np.maximum(0.0, (csum[win:] - csum[:-win]) / win))

    start_thresh = 10 ** (-46.0 / 20.0)
    end_thresh = 10 ** (-38.0 / 20.0)

    above_start = np.nonzero(env >= start_thresh)[0]
    start_idx = int(above_start[0]) if len(above_start) else 0
    # Step back 5ms before onset so first transient isn't clipped
    start_idx = max(0, start_idx - int(sr * 0.005))

    above_end = np.nonzero(env >= end_thresh)[0]
    raw_end = int(above_end[-1]) + win if len(above_end) else len(mix)
    raw_end = min(len(mix), raw_end)

    # Snap duration to exact integer bars (4 beats) for seamless musical looping
    bar_samples = sr * (60.0 / bpm) * 4.0
    avail = raw_end - start_idx
    bars = max(4, int(avail // bar_samples))
    end_idx = min(len(mix), start_idx + int(round(bars * bar_samples)))
    return start_idx, end_idx


def apply_loop_crossfade(x: np.ndarray, start_idx: int, end_idx: int, sr: int, xfade_ms: float = 25.0) -> np.ndarray:
    """
    Create a click-free seamless loop of exact length (end_idx - start_idx) by blending
    xfade_ms of pre-start/post-end tail into the loop boundary using equal-power weights.
    """
    seg = x[start_idx:end_idx].copy()
    xf = min(int(sr * xfade_ms / 1000.0), len(seg) // 16)
    if xf <= 4:
        return seg

    # If there is audio after end_idx, fold it into the beginning of seg for seamless loop wrap
    post_avail = min(xf, len(x) - end_idx)
    if post_avail > 8:
        u = np.linspace(0.0, 1.0, post_avail, dtype=np.float64)[:, None]
        fade_in = np.sin(u * np.pi * 0.5)
        fade_out = np.cos(u * np.pi * 0.5)
        seg[:post_avail] = seg[:post_avail] * fade_in + x[end_idx:end_idx + post_avail] * fade_out
    else:
        # Fallback: gentle 8ms micro edge fade so there is never a DC pop
        edge = min(int(sr * 0.008), len(seg) // 32)
        u = np.linspace(0.0, 1.0, edge, dtype=np.float64)[:, None]
        seg[:edge] *= np.sin(u * np.pi * 0.5)
        seg[-edge:] *= np.cos(u * np.pi * 0.5)

    return np.clip(seg, -0.99, 0.99)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    TMP_WAV.mkdir(parents=True, exist_ok=True)

    manifest = {
        "schemaVersion": 1,
        "engine": "demucs-htdemucs-4stem",
        "stemNames": list(STEM_NAMES),
        "defaultLayout": "unified",
        "unifiedSanctuaryTrack": "combat",
        "tracks": {},
        "totalBytes": 0,
        "totalFiles": 0,
    }

    for scene_key, stem_dir_name, bpm, gain, label in TRACKS:
        src_dir = DEMUCS_DIR / stem_dir_name
        out_dir = OUT_ROOT / scene_key
        out_dir.mkdir(parents=True, exist_ok=True)

        # Load all 4 stems and compute their exact sum for shared beat-snapped span
        arrays = {}
        sr = None
        for s in STEM_NAMES:
            arr, file_sr = sf.read(src_dir / f"{s}.wav", always_2d=True, dtype="float64")
            sr = file_sr
            arrays[s] = arr
        min_len = min(len(a) for a in arrays.values())
        for s in STEM_NAMES:
            arrays[s] = arrays[s][:min_len]
        mix_sum = sum(arrays.values())

        start_idx, end_idx = find_active_span(mix_sum, sr, bpm)
        dur_sec = (end_idx - start_idx) / sr
        bars = round(dur_sec / ((60.0 / bpm) * 4.0))

        track_entry = {
            "scene": scene_key,
            "sourceTrack": stem_dir_name,
            "label": label,
            "bpm": bpm,
            "gain": gain,
            "sampleRate": sr,
            "durationSec": round(dur_sec, 4),
            "bars": int(bars),
            "loopStart": 0,
            "loopEnd": round(dur_sec, 4),
            "stems": {},
        }

        track_bytes = 0
        for s in STEM_NAMES:
            looped = apply_loop_crossfade(arrays[s], start_idx, end_idx, sr, xfade_ms=25.0)
            rms = float(20.0 * np.log10(np.sqrt(np.mean(looped * looped)) + 1e-12))
            peak = float(20.0 * np.log10(np.max(np.abs(looped)) + 1e-12))

            tmp_wav_path = TMP_WAV / f"{scene_key}_{s}.wav"
            sf.write(tmp_wav_path, looped.astype(np.float32), sr, subtype="PCM_16")

            ogg_path = out_dir / f"{s}.ogg"
            # Use Vorbis q=3 (~112 kbps) for active stems, q=1 for near-silent vocals (< -45 dBFS)
            q_val = "1" if rms < -45.0 else "3"
            subprocess.run(
                [ff, "-y", "-hide_banner", "-loglevel", "error", "-i", str(tmp_wav_path),
                 "-c:a", "libvorbis", "-q:a", q_val, str(ogg_path)],
                check=True,
            )
            sz = ogg_path.stat().st_size
            track_bytes += sz
            manifest["totalBytes"] += sz
            manifest["totalFiles"] += 1
            rel_url = f"assets/audio/multi_stems/{scene_key}/{s}.ogg"
            track_entry["stems"][s] = {
                "url": rel_url,
                "bytes": sz,
                "sha256": sha256_file(ogg_path)[:16],
                "rmsDb": round(rms, 2),
                "peakDb": round(peak, 2),
                "active": rms > -45.0,
            }
            print(f"{scene_key:9s}/{s:6s}: rms={rms:6.1f} dB  peak={peak:5.1f} dB  {sz/1024:5.0f} KB  bars={bars} ({dur_sec:.2f}s)")

        track_entry["totalBytes"] = track_bytes
        manifest["tracks"][scene_key] = track_entry

    manifest_path = OUT_ROOT / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"MULTI_STEM_BUILD_OK files={manifest['totalFiles']} totalMB={manifest['totalBytes']/1024/1024:.2f}")


if __name__ == "__main__":
    main()
