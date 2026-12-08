#!/usr/bin/env python3
"""
scripts/curate_cc0_foley_pack.py — Ver 16.3 真实 CC0 拟音音源筛选、剪辑、归一化与编码管线

从已下载的 CC0-1.0 公开音频包（Kenney.nl / OpenGameArt / wyzowl-sfx-kit）中
精选 22 组槽位 × 2 变体 = 44 个纯实录/专业制作拟音样本，去除首尾静音并峰值归一化至 -1.5 dBFS，
编码为轻量 Ogg Vorbis (.ogg) 落盘至 assets/audio/sfx/，彻底消除旧版 MIDI 合成器听感。
"""
import pathlib
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from math import gcd

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
SFX_DIR = REPO_ROOT / "assets" / "audio" / "sfx"
SCRATCH_AUDIO = pathlib.Path(
    r"C:\Users\Administrator\.gemini\antigravity\brain\862449b6-9422-488b-ab73-0495f2c58c62\scratch\cc0_audio_sources"
)

TARGET_SR = 44100


def load_mono(rel_path: str, max_sec: float | None = None, offset_sec: float = 0.0) -> np.ndarray:
    p = SCRATCH_AUDIO / rel_path
    if not p.exists():
        raise FileNotFoundError(f"Missing CC0 source: {p}")
    data, sr = sf.read(str(p), dtype="float32", always_2d=True)
    mono = np.mean(data, axis=1).astype(np.float32)
    if sr != TARGET_SR:
        g = gcd(sr, TARGET_SR)
        mono = resample_poly(mono, TARGET_SR // g, sr // g).astype(np.float32)
    if offset_sec > 0:
        mono = mono[int(offset_sec * TARGET_SR):]
    if max_sec is not None:
        mono = mono[: int(max_sec * TARGET_SR)]
    return mono


def trim_silence(x: np.ndarray, thresh_db: float = -50.0, pad_ms: float = 4.0) -> np.ndarray:
    if len(x) == 0:
        return x
    peak = float(np.max(np.abs(x)))
    if peak < 1e-6:
        return x
    thresh = peak * (10.0 ** (thresh_db / 20.0))
    idx = np.where(np.abs(x) >= thresh)[0]
    if len(idx) == 0:
        return x
    pad = int(pad_ms * 0.001 * TARGET_SR)
    start = max(0, int(idx[0]) - pad)
    end = min(len(x), int(idx[-1]) + pad + 1)
    return x[start:end]


def polish_clip(x: np.ndarray, fade_in_ms: float = 2.0, fade_out_ms: float = 16.0, target_db: float = -1.5) -> np.ndarray:
    x = trim_silence(x)
    n = len(x)
    if n < 16:
        return x
    fi = min(n // 4, max(1, int(fade_in_ms * 0.001 * TARGET_SR)))
    fo = min(n // 2, max(1, int(fade_out_ms * 0.001 * TARGET_SR)))
    out = x.copy()
    out[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    out[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)
    peak = float(np.max(np.abs(out)))
    if peak > 1e-6:
        target_amp = 10.0 ** (target_db / 20.0)
        out = out * (target_amp / peak)
    return np.clip(out, -0.98, 0.98).astype(np.float32)


def mix_layers(*layers: tuple[np.ndarray, float, float]) -> np.ndarray:
    """将多个真实 CC0 录音按 (样本, 增益, 延迟秒) 叠加"""
    max_len = max(int(delay * TARGET_SR) + len(arr) for arr, _, delay in layers)
    buf = np.zeros(max_len, dtype=np.float32)
    for arr, gain, delay in layers:
        st = int(delay * TARGET_SR)
        buf[st : st + len(arr)] += arr * float(gain)
    return buf


K_IMP = "kenney_impact/kenney-impact-sounds-for-godot-main/addons/kenney impact sounds"
K_RPG = "kenney_rpg/kenney-rpg-audio-for-godot-main/addons/kenney rpg audio"
K_SCI = "kenney_scifi/kenney-sci-fi-sounds-for-godot-main/addons/kenney sci-fi sounds"
K_UI = "kenney_interface/Audio"
OGA_WM = "oga_wood_metal"


def build_curated_slots() -> dict[str, list[tuple[str, np.ndarray]]]:
    slots: dict[str, list[tuple[str, np.ndarray]]] = {}

    # 1. 摇球釜玻璃珠与黄铜碰撞
    slots["gacha_shaker_clink"] = [
        ("Kenney Impact + RPG", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_glass_light_000.ogg", 0.28), 0.9, 0.0),
            (load_mono(f"{K_RPG}/handle_coins.ogg", 0.26), 0.38, 0.012),
        ))),
        ("Kenney Impact + RPG", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_glass_light_003.ogg", 0.28), 0.9, 0.0),
            (load_mono(f"{K_RPG}/metal_click.ogg", 0.22), 0.42, 0.008),
        ))),
    ]

    # 2. 分馏仪黄铜总闸开启
    slots["gacha_gate_open"] = [
        ("Kenney RPG + OGA Wood&Metal", polish_clip(mix_layers(
            (load_mono(f"{K_RPG}/metal_latch.ogg", 0.45), 0.85, 0.0),
            (load_mono(f"{OGA_WM}/metal_open_01.ogg", 0.50), 0.65, 0.02),
        ))),
        ("Kenney RPG + OGA Wood&Metal", polish_clip(mix_layers(
            (load_mono(f"{K_RPG}/door_open_1.ogg", 0.48), 0.80, 0.0),
            (load_mono(f"{OGA_WM}/lock_open_01.ogg", 0.45), 0.70, 0.015),
        ))),
    ]

    # 3. 十二曜黄铜分馏轮绿金通行棘轮
    slots["gacha_wheel_open"] = [
        ("Kenney RPG", polish_clip(load_mono(f"{K_RPG}/metal_click.ogg", 0.24))),
        ("Kenney Interface", polish_clip(load_mono(f"{K_UI}/click_004.ogg", 0.24))),
    ]

    # 4. 暗铁死格重锁落栓
    slots["gacha_wheel_locked"] = [
        ("Kenney Impact + RPG", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_metal_heavy_001.ogg", 0.38), 0.85, 0.0),
            (load_mono(f"{K_RPG}/door_close_2.ogg", 0.35), 0.55, 0.01),
        ))),
        ("Kenney Impact + OGA Wood&Metal", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_plate_heavy_002.ogg", 0.38), 0.85, 0.0),
            (load_mono(f"{OGA_WM}/metal_close_01.ogg", 0.35), 0.55, 0.01),
        ))),
    ]

    # 5. 高稀有度慢动作重钟与能量涌动
    slots["gacha_rare_slowmo"] = [
        ("wyzowl + Kenney Impact + OGA Magic", polish_clip(mix_layers(
            (load_mono("wyzowl/bass-sub-drop-short.wav", 0.95), 0.85, 0.0),
            (load_mono(f"{K_IMP}/impact_bell_heavy_001.ogg", 0.90), 0.72, 0.02),
            (load_mono("oga_magic/magical_1.ogg", 0.85), 0.45, 0.05),
        ), fade_out_ms=45)),
        ("wyzowl + Kenney Impact + OGA Magic", polish_clip(mix_layers(
            (load_mono("wyzowl/boom-drop-medium.wav", 0.95), 0.78, 0.0),
            (load_mono(f"{K_IMP}/impact_bell_heavy_003.ogg", 0.90), 0.75, 0.02),
            (load_mono("oga_magic/magical_3.ogg", 0.85), 0.48, 0.04),
        ), fade_out_ms=45)),
    ]

    # 6. 高稀有/奇迹珠凯旋出货钟鸣
    slots["gacha_golden_reveal"] = [
        ("Kenney Impact + wyzowl + OGA Magic", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_bell_heavy_000.ogg", 0.95), 0.82, 0.0),
            (load_mono("wyzowl/appear-materialise.wav", 0.95), 0.65, 0.02),
            (load_mono("oga_magic/magical_1.ogg", 0.90), 0.55, 0.04),
        ), fade_out_ms=50)),
        ("Kenney Impact + wyzowl + OGA Magic", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_bell_heavy_004.ogg", 0.95), 0.82, 0.0),
            (load_mono("wyzowl/appear-burst.wav", 0.90), 0.62, 0.015),
            (load_mono("oga_magic/magical_3.ogg", 0.90), 0.55, 0.03),
        ), fade_out_ms=50)),
    ]

    # 7. 炼金倍率熔炉秘银钉盘撞击（玻璃/金属清脆撞击，彻底去除 MIDI 感）
    slots["forge_peg_hit"] = [
        ("Kenney Impact", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_glass_medium_001.ogg", 0.24), 0.78, 0.0),
            (load_mono(f"{K_IMP}/impact_metal_light_002.ogg", 0.22), 0.45, 0.0),
        ))),
        ("Kenney Impact", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_glass_medium_003.ogg", 0.24), 0.78, 0.0),
            (load_mono(f"{K_IMP}/impact_metal_light_004.ogg", 0.22), 0.45, 0.0),
        ))),
    ]

    # 8. 3D 元素珠慢动作特写悬停折射
    slots["forge_orb_showcase"] = [
        ("Kenney Interface + wyzowl", polish_clip(mix_layers(
            (load_mono("wyzowl/appear-materialise.wav", 0.78), 0.72, 0.0),
            (load_mono(f"{K_UI}/glass_004.ogg", 0.55), 0.65, 0.04),
        ), fade_out_ms=35)),
        ("Kenney Interface + OGA Magic", polish_clip(mix_layers(
            (load_mono("oga_magic/magical_1.ogg", 0.78), 0.70, 0.0),
            (load_mono(f"{K_UI}/glass_006.ogg", 0.55), 0.65, 0.03),
        ), fade_out_ms=35)),
    ]

    # 9. 齐心融核进化淬火光爆
    slots["forge_evolve_burst"] = [
        ("wyzowl + Kenney Impact + OGA Magic", polish_clip(mix_layers(
            (load_mono("wyzowl/boom-hit-strong.wav", 0.92), 0.85, 0.0),
            (load_mono(f"{K_IMP}/impact_bell_heavy_002.ogg", 0.85), 0.68, 0.02),
            (load_mono("oga_magic/magical_3.ogg", 0.85), 0.52, 0.04),
        ), fade_out_ms=45)),
        ("wyzowl + Kenney SciFi + Kenney Impact", polish_clip(mix_layers(
            (load_mono("wyzowl/appear-burst.wav", 0.90), 0.80, 0.0),
            (load_mono(f"{K_SCI}/low_frequency_explosion_000.ogg", 0.85), 0.65, 0.0),
            (load_mono(f"{K_IMP}/impact_bell_heavy_000.ogg", 0.85), 0.62, 0.03),
        ), fade_out_ms=45)),
    ]

    # 10. 超凡淬火成功（赤铁入油蒸汽 + 古铜重钟）
    slots["refine_quench_ok"] = [
        ("Kenney SciFi + Impact", polish_clip(mix_layers(
            (load_mono(f"{K_SCI}/thruster_fire_000.ogg", 0.65), 0.72, 0.0),
            (load_mono(f"{K_IMP}/impact_bell_heavy_001.ogg", 0.82), 0.78, 0.04),
        ), fade_out_ms=40)),
        ("Kenney SciFi + Impact", polish_clip(mix_layers(
            (load_mono(f"{K_SCI}/thruster_fire_002.ogg", 0.65), 0.72, 0.0),
            (load_mono(f"{K_IMP}/impact_bell_heavy_003.ogg", 0.82), 0.78, 0.04),
        ), fade_out_ms=40)),
    ]

    # 11. 超凡淬火微裂（玻璃与金属脆裂）
    slots["refine_crack"] = [
        ("Kenney Impact", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_glass_heavy_000.ogg", 0.50), 0.88, 0.0),
            (load_mono(f"{K_IMP}/impact_mining_002.ogg", 0.45), 0.52, 0.01),
        ))),
        ("Kenney Impact", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_glass_heavy_003.ogg", 0.50), 0.88, 0.0),
            (load_mono(f"{K_IMP}/impact_mining_004.ogg", 0.45), 0.52, 0.01),
        ))),
    ]

    # 12. 黄铜炼金机匣弹珠击发
    slots["combat_shoot"] = [
        ("Kenney RPG + Impact", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_metal_light_000.ogg", 0.22), 0.72, 0.0),
            (load_mono(f"{K_RPG}/metal_latch.ogg", 0.22), 0.55, 0.0),
        ))),
        ("Kenney RPG + Impact", polish_clip(mix_layers(
            (load_mono(f"{K_IMP}/impact_metal_light_003.ogg", 0.22), 0.72, 0.0),
            (load_mono(f"{K_RPG}/knife_slice.ogg", 0.20), 0.48, 0.0),
        ))),
    ]

    # 13. 烈焰炼金油点燃轰鸣
    slots["combat_hit_pyro"] = [
        ("Kenney SciFi", polish_clip(load_mono(f"{K_SCI}/thruster_fire_001.ogg", 0.38))),
        ("Kenney SciFi", polish_clip(load_mono(f"{K_SCI}/thruster_fire_004.ogg", 0.38))),
    ]

    # 14. 寒冰水晶结霜脆裂
    slots["combat_hit_cryo"] = [
        ("Kenney Impact", polish_clip(load_mono(f"{K_IMP}/impact_glass_heavy_001.ogg", 0.36))),
        ("Kenney Impact", polish_clip(load_mono(f"{K_IMP}/impact_glass_heavy_004.ogg", 0.36))),
    ]

    # 15. 特斯拉炼金线圈电弧击穿
    slots["combat_hit_lightning"] = [
        ("Kenney SciFi", polish_clip(load_mono(f"{K_SCI}/laser_small_001.ogg", 0.34))),
        ("Kenney SciFi", polish_clip(load_mono(f"{K_SCI}/force_field_002.ogg", 0.36))),
    ]

    # 16. 剧毒酸液烧杯沸腾腐蚀
    slots["combat_hit_venom"] = [
        ("Kenney SciFi", polish_clip(load_mono(f"{K_SCI}/slime_000.ogg", 0.36))),
        ("Kenney SciFi", polish_clip(load_mono(f"{K_SCI}/slime_001.ogg", 0.36))),
    ]

    # 17. 炼金爆破药瓶深沉轰鸣
    slots["combat_explosion"] = [
        ("Kenney SciFi", polish_clip(mix_layers(
            (load_mono(f"{K_SCI}/explosion_crunch_000.ogg", 0.68), 0.85, 0.0),
            (load_mono(f"{K_SCI}/low_frequency_explosion_000.ogg", 0.68), 0.65, 0.0),
        ))),
        ("Kenney SciFi", polish_clip(mix_layers(
            (load_mono(f"{K_SCI}/explosion_crunch_002.ogg", 0.68), 0.85, 0.0),
            (load_mono(f"{K_SCI}/low_frequency_explosion_001.ogg", 0.68), 0.65, 0.0),
        ))),
    ]

    # 18. 黄铜旋钮与黑曜石板触觉点击
    slots["ui_brass_click"] = [
        ("Kenney Interface", polish_clip(load_mono(f"{K_UI}/click_002.ogg", 0.16))),
        ("Kenney Interface", polish_clip(load_mono(f"{K_UI}/click_003.ogg", 0.16))),
    ]

    # 19. [扩展] 符文锻铁台真实打铁重锤 (blacksmithhammer.wav + hammer_01..03)
    slots["anvil_strike"] = [
        ("OpenGameArt Blacksmith Hammer", polish_clip(load_mono("oga_anvil/blacksmithhammer.wav", 0.72), fade_out_ms=30)),
        ("OpenGameArt Wood&Metal + Kenney Impact", polish_clip(mix_layers(
            (load_mono(f"{OGA_WM}/hammer_01.ogg", 0.62), 0.88, 0.0),
            (load_mono(f"{K_IMP}/impact_metal_heavy_004.ogg", 0.55), 0.50, 0.0),
        ), fade_out_ms=30)),
    ]

    # 20. [扩展] 炼金倍率槽落袋撞击与水晶确认
    slots["forge_slot_land"] = [
        ("Kenney Interface + RPG", polish_clip(mix_layers(
            (load_mono(f"{K_UI}/glass_001.ogg", 0.42), 0.82, 0.0),
            (load_mono(f"{K_RPG}/handle_coins_2.ogg", 0.36), 0.45, 0.02),
        ))),
        ("Kenney Interface + RPG", polish_clip(mix_layers(
            (load_mono(f"{K_UI}/glass_003.ogg", 0.42), 0.82, 0.0),
            (load_mono(f"{K_RPG}/handle_coins.ogg", 0.36), 0.45, 0.02),
        ))),
    ]

    # 21. [扩展] 炼金倍率熔炉 Fever 狂热点火涌动
    slots["forge_fever_start"] = [
        ("Kenney SciFi + wyzowl + OGA Magic", polish_clip(mix_layers(
            (load_mono(f"{K_SCI}/thruster_fire_003.ogg", 0.82), 0.72, 0.0),
            (load_mono("wyzowl/appear-burst.wav", 0.85), 0.70, 0.02),
            (load_mono("oga_magic/magical_1.ogg", 0.80), 0.52, 0.05),
        ), fade_out_ms=40)),
        ("Kenney SciFi + wyzowl + OGA Magic", polish_clip(mix_layers(
            (load_mono(f"{K_SCI}/thruster_fire_000.ogg", 0.82), 0.72, 0.0),
            (load_mono("wyzowl/appear-materialise.wav", 0.85), 0.70, 0.02),
            (load_mono("oga_magic/magical_3.ogg", 0.80), 0.52, 0.05),
        ), fade_out_ms=40)),
    ]

    # 22. [扩展] 融核蓄力环绕共振
    slots["fusion_charge"] = [
        ("wyzowl + Kenney SciFi", polish_clip(mix_layers(
            (load_mono("wyzowl/bass-sub-drop-short.wav", 0.65), 0.75, 0.0),
            (load_mono(f"{K_SCI}/force_field_001.ogg", 0.62), 0.65, 0.02),
        ), fade_out_ms=35)),
        ("wyzowl + Kenney SciFi", polish_clip(mix_layers(
            (load_mono("wyzowl/appear-materialise.wav", 0.65), 0.75, 0.0),
            (load_mono(f"{K_SCI}/force_field_004.ogg", 0.62), 0.60, 0.02),
        ), fade_out_ms=35)),
    ]

    return slots


def main():
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    # 清理旧的 Python 合成 .wav 文件与旧 .ogg 文件
    removed = 0
    for old in list(SFX_DIR.glob("*.wav")) + list(SFX_DIR.glob("*.ogg")):
        old.unlink()
        removed += 1
    print(f"Cleaned {removed} old synthetic SFX files from {SFX_DIR}")

    slots = build_curated_slots()
    total_bytes = 0
    total_files = 0
    print(f"{'Filename':<36} {'Source':<36} {'Dur(s)':>6} {'Size(KB)':>8} {'RMS(dB)':>8}")
    print("-" * 100)
    for slot_id, variants in slots.items():
        for idx, (src_label, audio) in enumerate(variants, 1):
            out_name = f"{slot_id}_v{idx}.ogg"
            out_path = SFX_DIR / out_name
            sf.write(str(out_path), audio, TARGET_SR, format="OGG", subtype="VORBIS")
            sz = out_path.stat().st_size
            dur = len(audio) / TARGET_SR
            rms = 20.0 * np.log10(max(1e-6, float(np.sqrt(np.mean(audio * audio)))))
            total_bytes += sz
            total_files += 1
            print(f"{out_name:<36} {src_label:<36} {dur:6.2f} {sz/1024:8.1f} {rms:8.1f}")
    print("-" * 100)
    print(f"TOTAL: {total_files} files across {len(slots)} slots, {total_bytes/1024:.1f} KB")


if __name__ == "__main__":
    main()
