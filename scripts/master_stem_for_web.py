#!/usr/bin/env python3
"""
scripts/master_stem_for_web.py — Ver 14.0 方案 C 暗黑炼金分轨无缝循环母带化与 Web 压缩工具

功能（零外部二进制依赖，仅使用已安装的 numpy + scipy + soundfile）：
  1. 读取 Suno 导出的 48kHz WAV 母版（自动重采样至 44.1kHz 立体声）；
  2. 按目标 BPM 与小节数（如 96 BPM × 24 bars = 60.000s）自动在全曲能量最饱满稳定的主段选取精确整小节窗口；
  3. 实施 4 秒等功率折返交叉淡入淡出（Equal-Power Loop Tail Fold-Back），确保首尾无缝循环 0 咔哒、0 断尾；
  4. 施加暗黑炼金声学保护链：
     - 28 Hz 2 阶高通（去次声直流与低频浑浊）
     - 2.6 kHz -1.8 dB Q=0.9 轻度中高频避让凹槽（保护游戏内 1k–4kHz 钉盘与元素 SFX 清晰度）
     - -14 LUFS 近似 K 加权响度校准 + -1.0 dBTP 软限幅防削波；
  5. 编码输出为轻量级跨端 100% 兼容的 .mp3（iOS Safari / Android / Chrome / Edge 全支持）或 .ogg（Vorbis/Opus）。

用法：
  python scripts/master_stem_for_web.py <input.wav> --out <output.mp3> --bpm 96 --bars 24 --crossfade 4.0
"""
import argparse
import json
import math
import os
import sys
import numpy as np
import soundfile as sf
from scipy import signal


def biquad_peaking(sr: float, freq: float, q: float, gain_db: float):
    a = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq / sr
    alpha = math.sin(w0) / (2.0 * q)
    cos_w0 = math.cos(w0)
    b0 = 1.0 + alpha * a
    b1 = -2.0 * cos_w0
    b2 = 1.0 - alpha * a
    a0 = 1.0 + alpha / a
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha / a
    return np.array([b0 / a0, b1 / a0, b2 / a0]), np.array([1.0, a1 / a0, a2 / a0])


def k_weighted_lufs(audio: np.ndarray, sr: float) -> float:
    """近似 ITU-R BS.1770 K-Weighted 积分响度估算（dB LUFS）。"""
    # 高通 60Hz + 高频搁架近似人耳/K 加权
    sos_hp = signal.butter(2, 60.0 / (sr * 0.5), btype="highpass", output="sos")
    weighted = signal.sosfilt(sos_hp, audio, axis=0)
    mean_sq = float(np.mean(weighted ** 2))
    if mean_sq <= 1e-12:
        return -70.0
    return -0.691 + 10.0 * math.log10(mean_sq)


def pick_best_loop_start(audio: np.ndarray, sr: int, loop_len: int, fade_len: int, bpm: float) -> int:
    """跳过前奏静默与尾奏渐弱，在能量饱满且首尾频谱相近处选取最优小节对齐起点。"""
    total = len(audio)
    needed = loop_len + fade_len
    if total <= needed:
        return 0

    bar_samples = int(round((60.0 / bpm) * 4.0 * sr))
    mono = np.mean(audio, axis=1) if audio.ndim > 1 else audio

    # 候选起点：跳过前 4 小节（或 10% 曲长），保留尾部足够空间
    min_start = min(total - needed, max(bar_samples * 4, int(total * 0.12)))
    max_start = max(min_start, min(total - needed, int(total * 0.55)))

    best_start = min_start
    best_score = -1e9
    step = max(bar_samples, sr)
    pos = min_start
    while pos <= max_start:
        seg = mono[pos : pos + loop_len]
        rms_all = float(np.sqrt(np.mean(seg ** 2) + 1e-12))
        head_rms = float(np.sqrt(np.mean(mono[pos : pos + fade_len] ** 2) + 1e-12))
        tail_rms = float(np.sqrt(np.mean(mono[pos + loop_len : pos + loop_len + fade_len] ** 2) + 1e-12))
        # 偏好整体能量饱满、且接缝处首尾能量一致、无剧烈跌落的段落
        seam_diff = abs(math.log((head_rms + 1e-6) / (tail_rms + 1e-6)))
        min_edge = min(head_rms, tail_rms)
        score = math.log(rms_all + 1e-6) + 0.5 * math.log(min_edge + 1e-6) - 1.4 * seam_diff
        if score > best_score:
            best_score = score
            best_start = pos
        pos += step

    return int(best_start)


def master_stem(
    input_path: str,
    output_path: str,
    bpm: float = 96.0,
    bars: int = 24,
    crossfade_sec: float = 4.0,
    target_lufs: float = -14.0,
    target_sr: int = 44100,
    sfx_scoop_db: float = -1.8,
):
    data, sr = sf.read(input_path, dtype="float64", always_2d=True)
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    elif data.shape[1] > 2:
        data = data[:, :2]

    # 重采样至 44.1kHz（标准 Web 音乐规格）
    if sr != target_sr:
        gcd = math.gcd(int(sr), int(target_sr))
        up = int(target_sr) // gcd
        down = int(sr) // gcd
        data = signal.resample_poly(data, up, down, axis=0)
        sr = target_sr

    bar_sec = (60.0 / bpm) * 4.0
    loop_sec = bars * bar_sec
    loop_len = int(round(loop_sec * sr))
    fade_len = min(int(round(crossfade_sec * sr)), max(1, loop_len // 6))

    # 若原曲比目标短，自动缩减整小节数（按 8 小节对齐）
    while loop_len + fade_len > len(data) and bars > 8:
        bars = max(8, bars - 4)
        loop_sec = bars * bar_sec
        loop_len = int(round(loop_sec * sr))
        fade_len = min(int(round(crossfade_sec * sr)), max(1, loop_len // 6))

    if len(data) < loop_len + fade_len:
        # 极端短音频保护
        loop_len = max(sr * 4, len(data) - fade_len)

    start_idx = pick_best_loop_start(data, sr, loop_len, fade_len, bpm)
    body = data[start_idx : start_idx + loop_len].copy()
    tail = data[start_idx + loop_len : start_idx + loop_len + fade_len].copy()

    # 等功率循环尾段折返（tail 淡出叠加到 body 开头淡入，实现 100% 零咔哒无缝闭合）
    if len(tail) == fade_len and fade_len > 16:
        t = np.linspace(0.0, 1.0, fade_len, endpoint=False)[:, None]
        fade_in = np.sin(t * (math.pi * 0.5))
        fade_out = np.cos(t * (math.pi * 0.5))
        body[:fade_len] = body[:fade_len] * fade_in + tail * fade_out

    # 1. 28 Hz 2 阶高通去除次声直流
    sos_hp = signal.butter(2, 28.0 / (sr * 0.5), btype="highpass", output="sos")
    body = signal.sosfiltfilt(sos_hp, body, axis=0)

    # 2. 2.6 kHz -1.8 dB 宽槽避让（保护 1k–4kHz 钉盘与元素 SFX 清晰穿透）
    if abs(sfx_scoop_db) > 0.05:
        b_eq, a_eq = biquad_peaking(sr, 2600.0, 0.9, sfx_scoop_db)
        body = signal.lfilter(b_eq, a_eq, body, axis=0)

    # 3. -14 LUFS 响度校准
    cur_lufs = k_weighted_lufs(body, sr)
    gain_db = max(-18.0, min(14.0, target_lufs - cur_lufs))
    body *= 10.0 ** (gain_db / 20.0)

    # 4. 温和双曲正切软限幅（True Peak <= -1.0 dBTP ≈ 0.891）
    ceil_amp = 10.0 ** (-1.0 / 20.0)
    peak_before = float(np.max(np.abs(body)))
    if peak_before > ceil_amp:
        drive = 1.0 / ceil_amp
        body = np.tanh(body * drive) * ceil_amp

    # 5. 首尾 2ms 极短微零点对齐（消除极端样本跳变）
    edge = min(int(sr * 0.002), len(body) // 10)
    if edge > 4:
        seam_mid = 0.5 * (body[0] + body[-1])
        ramp = np.linspace(1.0, 0.0, edge)[:, None]
        body[:edge] += (seam_mid - body[0]) * ramp
        body[-edge:] += (seam_mid - body[-1]) * ramp[::-1]

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    ext = os.path.splitext(output_path)[1].lower()
    if ext == ".ogg":
        sf.write(output_path, body.astype(np.float32), sr, format="OGG", subtype="VORBIS")
    elif ext == ".mp3":
        sf.write(output_path, body.astype(np.float32), sr, format="MP3", subtype="MPEG_LAYER_III")
    else:
        sf.write(output_path, body.astype(np.float32), sr, subtype="PCM_16")

    final_lufs = k_weighted_lufs(body, sr)
    final_peak_db = 20.0 * math.log10(max(1e-9, float(np.max(np.abs(body)))))
    size_bytes = os.path.getsize(output_path)

    return {
        "input": input_path,
        "output": output_path,
        "bpm": bpm,
        "bars": bars,
        "startSec": round(start_idx / sr, 3),
        "loopDurationSec": round(len(body) / sr, 3),
        "crossfadeSec": round(fade_len / sr, 3),
        "sampleRate": sr,
        "lufs": round(final_lufs, 2),
        "peakDbtp": round(final_peak_db, 2),
        "sizeBytes": size_bytes,
        "sizeKB": round(size_bytes / 1024.0, 1),
    }


def main():
    p = argparse.ArgumentParser(description="Master a Suno WAV into a seamless web loop stem (.mp3 / .ogg)")
    p.add_argument("input", help="Input WAV/audio path")
    p.add_argument("--out", required=True, help="Output .mp3 or .ogg path")
    p.add_argument("--bpm", type=float, default=96.0)
    p.add_argument("--bars", type=int, default=24)
    p.add_argument("--crossfade", type=float, default=4.0)
    p.add_argument("--lufs", type=float, default=-14.0)
    p.add_argument("--scoop-db", type=float, default=-1.8)
    args = p.parse_args()

    res = master_stem(
        args.input,
        args.out,
        bpm=args.bpm,
        bars=args.bars,
        crossfade_sec=args.crossfade,
        target_lufs=args.lufs,
        sfx_scoop_db=args.scoop_db,
    )
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
