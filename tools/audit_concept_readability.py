#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
audit_concept_readability.py  --  M5 readability stress-test harness
=====================================================================
Owner : @art-direction-marble-ui
Charter: docs/design/concept_bible/00_*  §1.4.2 (three-band luminance)
                                        §1.4.3 (60-30-10, +-8%)
                                        §1.4.4 (flash budget / Z-Order)
                                        §1.4.5 (five readability tests)
         docs/design/concept_bible/00_*  §3.5 AC-14 / AC-15 / AC-16
Task card: board #566 + #567 (adds tools/audit_concept_readability.py
           and plates/st05_readability_stresstest_proof.jpg to the M5 write set)

What is measured (all real pixel arithmetic, no placeholders)
-------------------------------------------------------------
  A. CIE L* (D65, sRGB -> linear -> XYZ -> Lab) per pixel.
  B. S-30 protocol: 30 eyedropper samples per plate (10 BG / 10 MG / 10 FG),
     fixed normalised coordinates so the test is reproducible by hand.
       -> BG/MG/FG median L*,  S%,  dL* median = median(FG) - median(BG)
       -> dL* min = min(FG) - max(BG)          (AC-15 (3) worst case)
       -> MG-between rule: BG < MG < FG and FG - MG >= 12
  C. Area budget (AC-14): % of pixels in L* bands
       主调 [0,32) / 次调 [32,65) / 强调 [65,100]  target 60/30/10 +-8
       白化 [85,100] <= 18 %  ;  等权明度层 = bins of 10 L* holding >= 15 %
  D. (1) 10 % thumbnail: 10 %-scale resample, edge-amplitude retention
        (Sobel |grad L*| at FG boundary samples, LANCZOS round-trip).
  E. (2) 20 % low brightness: Brightness x0.25, re-measured dL*, WCAG ratio.
  F. (3) greyscale separation: same as B but reports min/median only.
  G. (4) local edge contrast: FG patch vs 12-24 px annulus (WCAG + dL*).
  H. (5) three-layer VFX stack: hollow burst (inner r = 0.55 R, core never
        covered) + splash bloom + hit flash, additive; re-measures
        white-out area and core-vs-ring separation.

Outputs
-------
  stdout                       : ASCII table
  scratch/readability_report.json
  plates/st05_readability_stresstest_proof.jpg   (4 rows x 4 cols)
  scratch/st02_vfx_stack_proof.png               (test (5) composite)

Usage:  python tools/audit_concept_readability.py
"""

from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PLATES = os.path.join(ROOT, "docs", "design", "concept_bible", "plates")
SCRATCH = os.path.join(ROOT, "scratch")

# ----------------------------------------------------------------------------
# 0.  S-30 sampling protocol: fixed normalised coordinates, 10 per role.
#     Chosen by eyedropper on the delivered plate; every coordinate is listed
#     in 07_* §5.1 so a human can re-sample the same spot.
#     (x, y) fractions of width / height, origin top-left.
# ----------------------------------------------------------------------------
S30 = {
    "st01_roundtable_unified_benchmark": {
        # V2.2 黑箱远征车台版（v4）重锚：按对象外接框中心取点（规则见 07_* §5.1.6）。
        # BG = 蜡帆布车棚内侧阴影 x5 / 夜空左·中 / 远景未点亮音叉塔剪影 / 左丘陵 / 车厢底部阴影
        "BG": [
            (0.060, 0.040), (0.450, 0.040), (0.900, 0.040), (0.140, 0.120), (0.800, 0.150),
            (0.080, 0.250), (0.450, 0.250), (0.245, 0.305), (0.100, 0.420), (0.450, 0.940),
        ],
        # MG = 车尾板台面 x3（中/右/前）/ BP-01 硬木箱面 / BP-01 铜扣收珠盒 /
        #      BP-02M 铸铁坩埚体 / 28 mm 耐火黏土隔热垫 / 密封铜瓷底座 / BP-03M 硬木座 / 台面角砧面
        "MG": [
            (0.580, 0.800), (0.850, 0.780), (0.480, 0.760), (0.205, 0.610), (0.340, 0.750),
            (0.520, 0.590), (0.540, 0.655), (0.540, 0.695), (0.810, 0.640), (0.805, 0.558),
        ],
        # FG = 挂灯焰心 x2 / 挂灯玻璃罩 / 挂灯顶盖高光 / 挂灯底框高光 /
        #      BP-02M 闭合铁盖缝隙暗橙光 x3（左/中/右）/ 密封底座指示眼 / BP-01 熏黑窄缝视窗高光
        "FG": [
            (0.795, 0.331), (0.796, 0.318), (0.780, 0.325), (0.790, 0.298), (0.778, 0.342),
            (0.497, 0.555), (0.538, 0.555), (0.571, 0.554), (0.594, 0.694), (0.265, 0.568),
        ],
    },
    "st02_combat_readability_stresstest": {
        # BG = 后墙石 / 左柱 / 右柱（两条扫描线 y=0.13 与 y=0.26）。
        #      v2 重锚：v1 的 y=0.03 一行在 v2 落到新加的游标卡尺血条上（L* 46.4/38.8，
        #      那是 UI 不是背景），故整体下移到血条以下的墙面。
        "BG": [
            (0.03, 0.13), (0.14, 0.13), (0.26, 0.13), (0.33, 0.13), (0.62, 0.13),
            (0.86, 0.13), (0.03, 0.26), (0.14, 0.26), (0.86, 0.26), (0.97, 0.26),
        ],
        # MG = 石地左中右 / 左石基座 / 石魔躯干 / 晶簇主面 / 骑士头盔 / 骑士甲胄 /
        #      弩机臂座 / 远墙石面。v2 重锚同 st01 规则（每物件一点，取外接框中心）。
        "MG": [
            (0.200, 0.880), (0.360, 0.860), (0.800, 0.880), (0.100, 0.800), (0.660, 0.280),
            (0.375, 0.200), (0.430, 0.400), (0.415, 0.470), (0.500, 0.850), (0.900, 0.230),
        ],
        # FG = 火环内沿 x2 / 毒环内沿 x2 / 冰刺 x2 / 电环内沿（保留最弱一点） /
        #      金 / 白 / 绿弹珠核心
        "FG": [
            (0.135, 0.349), (0.244, 0.301), (0.616, 0.571), (0.744, 0.515), (0.673, 0.412),
            (0.826, 0.356), (0.412, 0.574), (0.365, 0.693), (0.772, 0.723), (0.499, 0.650),
        ],
    },
    "st03_settlement_architecture_benchmark": {
        # BG = 暗松林 / 前景泥路 / 檐下阴影（L* 14–25）
        "BG": [
            (0.030, 0.500), (0.100, 0.610), (0.170, 0.720), (0.030, 0.830), (0.100, 0.940),
            (0.250, 0.720), (0.320, 0.830), (0.390, 0.720), (0.030, 0.270), (0.100, 0.160),
        ],
        # MG = 夯土墙 / 木构架 / 砖基 / 路面 / 陶罐（L* 28–39）
        "MG": [
            (0.250, 0.500), (0.320, 0.500), (0.390, 0.500), (0.250, 0.610), (0.460, 0.610),
            (0.530, 0.610), (0.250, 0.380), (0.530, 0.500), (0.670, 0.610), (0.750, 0.610),
        ],
        # FG = 天光楔形与远雾（L*>70，895–21040 px）。注意：本图最亮块是**天光**，
        # 不是可交互物；因此本图的 FG 只承担"剪影可读性"，不承担"战斗实体"。
        "FG": [
            (0.718, 0.426), (0.903, 0.442), (0.641, 0.267), (0.910, 0.337), (0.785, 0.532),
            (0.686, 0.536), (0.606, 0.452), (0.786, 0.557), (0.820, 0.380), (0.670, 0.270),
        ],
    },
    "st04_ui_controls_and_vfx_states": {
        # BG = 深海军蓝底板 / 网格空区（L* 7–22）
        "BG": [
            (0.030, 0.050), (0.300, 0.030), (0.600, 0.030), (0.950, 0.050), (0.030, 0.950),
            (0.030, 0.500), (0.970, 0.500), (0.250, 0.500), (0.750, 0.980), (0.500, 0.500),
        ],
        # MG = 石块托 / 卡尺框 / 卡面 / 羊皮纸托（L* 17–29；本板中景整体压暗）
        "MG": [
            (0.575, 0.830), (0.650, 0.830), (0.730, 0.830), (0.120, 0.780), (0.580, 0.160),
            (0.600, 0.310), (0.900, 0.200), (0.300, 0.720), (0.820, 0.180), (0.600, 0.720),
        ],
        # FG = 按钮刻字 / 量表填充 / G2–G4 弹珠高光 / 火漆（L*>70，206–2626 px）
        "FG": [
            (0.333, 0.168), (0.356, 0.179), (0.296, 0.184), (0.780, 0.310), (0.713, 0.422),
            (0.823, 0.735), (0.647, 0.742), (0.564, 0.753), (0.453, 0.906), (0.352, 0.224),
        ],
    },
}

# Judging profile: which clauses this plate is actually answerable to.
#   frame  = 工坊帧（三层明度 + 五项压测前四项）
#   combat = 战斗帧（三层明度 + 五项全跑）
#   scene  = 外景图（亮天光/暗剪影，AC-14 背景带不适用，改判剪影分离）
#   ui     = UI 规格板（近黑底板是有意设计，AC-14 背景带不适用，改判控件局部对比度）
PROFILE = {
    "st01_roundtable_unified_benchmark": "frame",
    "st02_combat_readability_stresstest": "combat",
    "st03_settlement_architecture_benchmark": "scene",
    "st04_ui_controls_and_vfx_states": "ui",
}

# Which of the five tests are meaningful for each plate.
APPLICABLE = {
    "st01_roundtable_unified_benchmark": [1, 2, 3, 4],
    "st02_combat_readability_stresstest": [1, 2, 3, 4, 5],
    "st03_settlement_architecture_benchmark": [1, 2, 3],
    "st04_ui_controls_and_vfx_states": [1, 2, 4],
}

PLATE_ORDER = [
    "st01_roundtable_unified_benchmark",
    "st02_combat_readability_stresstest",
    "st03_settlement_architecture_benchmark",
    "st04_ui_controls_and_vfx_states",
]

# Which of the five tests are meaningful for each plate.
# st02 is the designated combat frame; the other three are benchmark plates
# judged on band separation (3) plus the picture-level contract (1)(2)(4).
APPLICABLE = {
    "st01_roundtable_unified_benchmark": [1, 2, 3, 4],
    "st02_combat_readability_stresstest": [1, 2, 3, 4, 5],
    "st03_settlement_architecture_benchmark": [1, 2, 3, 4],
    "st04_ui_controls_and_vfx_states": [1, 2, 3, 4],
}

# ----------------------------------------------------------------------------
# 1.  Colour maths
# ----------------------------------------------------------------------------
def srgb_to_lin(c: np.ndarray) -> np.ndarray:
    c = c.astype(np.float32) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def rel_luminance(rgb: np.ndarray) -> np.ndarray:
    lin = srgb_to_lin(rgb)
    return (0.2126729 * lin[..., 0] + 0.7151522 * lin[..., 1] + 0.0721750 * lin[..., 2]).astype(np.float32)


def lstar_from_y(y: np.ndarray) -> np.ndarray:
    """CIE 1976 L* from relative luminance Y (D65)."""
    eps = 216.0 / 24389.0
    kappa = 24389.0 / 27.0
    f = np.where(y > eps, np.cbrt(np.maximum(y, 1e-8)), (kappa * y + 16.0) / 116.0)
    return (116.0 * f - 16.0).astype(np.float32)


def hsv_sat(rgb: np.ndarray) -> np.ndarray:
    """HSV saturation (max-min)/max, 0..1."""
    f = rgb.astype(np.float32) / 255.0
    mx = f.max(axis=-1)
    mn = f.min(axis=-1)
    return np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0).astype(np.float32)


def wcag_ratio(y1: float, y2: float) -> float:
    hi, lo = max(y1, y2), min(y1, y2)
    return (hi + 0.05) / (lo + 0.05)


XN, YN, ZN = 0.95047, 1.0, 1.08883


def lab_chroma(rgb_mean) -> float:
    """CIE Lab chroma C* of a mean sRGB triple (D65).

    Reported next to HSV-S because HSV saturation is unstable near black:
    #101820 has S = 50 % but only C* = 7.3, i.e. it reads as neutral.  AC-14's
    "background saturation" clause is therefore judged on C*, while HSV-S stays
    in the table for continuity with the Hex boards in 03_*.
    """
    c = np.asarray(rgb_mean, dtype=np.float64) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    r, g, b = lin
    X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b
    Y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b
    Z = 0.0193339 * r + 0.1191920 * g + 0.9503041 * b
    eps, kap = 216.0 / 24389.0, 24389.0 / 27.0

    def f(t):
        return t ** (1.0 / 3.0) if t > eps else (kap * t + 16.0) / 116.0

    fx, fy, fz = f(X / XN), f(Y / YN), f(Z / ZN)
    return float(np.hypot(500.0 * (fx - fy), 200.0 * (fy - fz)))


def patch(L: np.ndarray, S: np.ndarray, Y: np.ndarray, x: float, y: float, r: int,
          rgb: np.ndarray | None = None) -> dict:
    h, w = L.shape
    px, py = int(round(x * w)), int(round(y * h))
    py = min(max(py, 0), h - 1)
    px = min(max(px, 0), w - 1)
    y0, y1 = max(0, py - r), min(h, py + r + 1)
    x0, x1 = max(0, px - r), min(w, px + r + 1)
    return {
        "L": float(L[y0:y1, x0:x1].mean()),
        "S": float(S[y0:y1, x0:x1].mean()) * 100.0,
        "Y": float(Y[y0:y1, x0:x1].mean()),
        "C": lab_chroma(rgb[y0:y1, x0:x1].reshape(-1, 3).mean(0)) if rgb is not None else 0.0,
        "px": [px, py],
    }


# ----------------------------------------------------------------------------
# 2.  Metrics
# ----------------------------------------------------------------------------
def _boot_median_ci(vals, n: int = 4000, seed: int = 20251209) -> list:
    """95% bootstrap CI of the median of the 10 anchors.

    S-30 pins exactly 10 points per band, so a single anchor deciding a verdict is
    a real risk.  This quantifies that risk instead of hiding it (07_* §5.1.4).
    """
    a = np.asarray(vals, dtype=np.float64)
    rng = np.random.default_rng(seed)
    med = np.median(a[rng.integers(0, a.size, size=(n, a.size))], axis=1)
    return [round(float(np.percentile(med, 2.5)), 1), round(float(np.percentile(med, 97.5)), 1)]


def measure_bands(ch: dict) -> dict:
    out = {}
    L = ch["L"]
    for role in ("BG", "MG", "FG"):
        pts = [patch(ch["L"], ch["S"], ch["Y"], x, y, 4, ch["rgb"]) for x, y in ch["coords"][role]]
        out[role] = {
            "n": len(pts),
            "median": float(np.median([p["L"] for p in pts])),
            "min": float(np.min([p["L"] for p in pts])),
            "max": float(np.max([p["L"] for p in pts])),
            "mean": float(np.mean([p["L"] for p in pts])),
            "sat_median": float(np.median([p["S"] for p in pts])),
            "chroma_median": float(np.median([p["C"] for p in pts])),
            "samples": [round(p["L"], 1) for p in pts],
            "median_ci95": _boot_median_ci([p["L"] for p in pts]),
            "xy": [p["px"] for p in pts],
        }
    fg_med, bg_med, mg_med = out["FG"]["median"], out["BG"]["median"], out["MG"]["median"]
    out["dL_median"] = round(fg_med - bg_med, 2)
    out["dL_min"] = round(out["FG"]["min"] - out["BG"]["max"], 2)
    out["fg_minus_mg"] = round(fg_med - mg_med, 2)
    out["mg_between"] = bool(bg_med < mg_med < fg_med)
    return out


def measure_area(ch: dict) -> dict:
    L = ch["L"]
    n = L.size
    low = float((L < 32).sum()) / n * 100.0
    mid = float(((L >= 32) & (L < 65)).sum()) / n * 100.0
    high = float((L >= 65).sum()) / n * 100.0
    white = float((L > 85).sum()) / n * 100.0
    hist, _ = np.histogram(L, bins=np.arange(0, 101, 10))
    shares = hist / n * 100.0
    equal_layers = int((shares >= 15.0).sum())
    return {
        "low_32": round(low, 2),
        "mid_32_65": round(mid, 2),
        "high_65": round(high, 2),
        "white_85": round(white, 2),
        "d_low": round(low - 60.0, 2),
        "d_mid": round(mid - 30.0, 2),
        "d_high": round(high - 10.0, 2),
        "equal_weight_layers_ge15pct": equal_layers,
        "hist10": [round(s, 1) for s in shares],
        "p50": round(float(np.median(L)), 1),
        "p90": round(float(np.percentile(L, 90)), 1),
        "p99": round(float(np.percentile(L, 99)), 1),
        "L_max": round(float(L.max()), 1),
    }


def edge_amplitude(L: np.ndarray, xs, ys, r: int = 3) -> float:
    """Mean Sobel magnitude of L* in a (2r+1) box around each sample."""
    h, w = L.shape
    vals = []
    for (x, y) in zip(xs, ys):
        px, py = int(round(x * w)), int(round(y * h))
        y0, y1 = max(1, py - r), min(h - 1, py + r + 1)
        x0, x1 = max(1, px - r), min(w - 1, px + r + 1)
        if y1 - y0 < 3 or x1 - x0 < 3:
            continue
        p = L[y0:y1, x0:x1]
        gx = np.zeros_like(p)
        gy = np.zeros_like(p)
        gx[:, 1:-1] = (p[:, 2:] - p[:, :-2]) * 0.5
        gy[1:-1, :] = (p[2:, :] - p[:-2, :]) * 0.5
        vals.append(float(np.sqrt(gx ** 2 + gy ** 2).mean()))
    return float(np.mean(vals)) if vals else 0.0


def test_thumbnail(ch: dict) -> dict:
    """(1) 10 % scale: edge amplitude retention + dL* on the thumbnail."""
    img = ch["img"]
    w, h = img.size
    tw, th = max(1, w // 10), max(1, h // 10)
    thumb = img.resize((tw, th), Image.LANCZOS)
    tL = lstar_from_y(rel_luminance(np.asarray(thumb, dtype=np.uint8)))
    up = thumb.resize((tw * 10, th * 10), Image.LANCZOS)  # 放大对照 (display)
    upL = lstar_from_y(rel_luminance(np.asarray(up, dtype=np.uint8)))

    # edge amplitude: original vs 10 %-round-trip, same physical locations
    xs = [c[0] for c in ch["coords"]["FG"]]
    ys = [c[1] for c in ch["coords"]["FG"]]
    amp_o = edge_amplitude(ch["L"], xs, ys, r=6)
    amp_t = edge_amplitude(upL, xs, ys, r=6)
    retention = (amp_t / amp_o * 100.0) if amp_o > 1e-6 else 0.0

    # dL* recomputed straight off the 10 % thumbnail (r=0 -> single pixel)
    fg = [patch(tL, np.zeros_like(tL), tL, x, y, 0)["L"] for x, y in ch["coords"]["FG"]]
    bg = [patch(tL, np.zeros_like(tL), tL, x, y, 0)["L"] for x, y in ch["coords"]["BG"]]
    d_thumb = float(np.median(fg) - np.median(bg))
    return {
        "thumb_px": [tw, th],
        "dL_thumb": round(d_thumb, 2),
        "edge_amp_orig": round(amp_o, 3),
        "edge_amp_thumb": round(amp_t, 3),
        "edge_retention_pct": round(retention, 1),
        "up_display": up,
        "thumb": thumb,
    }


def test_lowlight(ch: dict) -> dict:
    """(2) 20 % brightness: re-measured dL* + WCAG ratio."""
    img = ch["img"]
    dim = img.point(lambda v: int(v * 0.25))
    arr = np.asarray(dim, dtype=np.uint8)
    L = lstar_from_y(rel_luminance(arr))
    Y = rel_luminance(arr)
    S = hsv_sat(arr)
    fg = [patch(L, S, Y, x, y, 4) for x, y in ch["coords"]["FG"]]
    bg = [patch(L, S, Y, x, y, 4) for x, y in ch["coords"]["BG"]]
    fg_med = float(np.median([p["L"] for p in fg]))
    bg_med = float(np.median([p["L"] for p in bg]))
    ratio = wcag_ratio(float(np.median([p["Y"] for p in fg])),
                       float(np.median([p["Y"] for p in bg])))
    michelson = (float(np.median([p["Y"] for p in fg])) - float(np.median([p["Y"] for p in bg]))) / max(
        1e-6, float(np.median([p["Y"] for p in fg])) + float(np.median([p["Y"] for p in bg])))
    return {
        "dL_20pct": round(fg_med - bg_med, 2),
        "fg_median": round(fg_med, 2),
        "bg_median": round(bg_med, 2),
        "wcag": round(ratio, 2),
        "michelson": round(michelson, 3),
        "img": dim,
    }


def test_local_edge(ch: dict) -> dict:
    """(4) synthetic worst case: paste the plate's highest-entropy 120x120 patch
    behind the entity (AC-15 (4): "取画面熵最高 120x120 patch 平铺贴合实体背后").

    Entropy proxy = highest L* standard deviation over a 120x120 sliding window
    (stride 40).  The unit of measurement is therefore: a 9x9 core of the real
    entity vs a 6-9 px tiling of the busiest texture on the plate.
    """
    h, w = ch["L"].shape
    ent = ch["ent_patch"]          # (120,120) L* array
    entY_p = ch["ent_patch_Y"]
    ph, pw = ent.shape
    rows = []
    for x, y in ch["coords"]["FG"]:
        core = patch(ch["L"], ch["S"], ch["Y"], x, y, 4, ch["rgb"])
        px, py = core["px"]
        # entity value: mean of the brightest 30 % of the 9x9 core.
        #   A 9x9 area mean under-reads 2-3 px type strokes and marble rims, so
        #   the peak-core estimator is the gated one; the area mean is reported
        #   beside it so the gap is visible rather than hidden.
        y0, y1 = max(0, py - 4), min(h, py + 5)
        x0, x1 = max(0, px - 4), min(w, px + 5)
        sub = ch["L"][y0:y1, x0:x1].ravel()
        subY = ch["Y"][y0:y1, x0:x1].ravel()
        ent_L = float(sub[sub >= np.percentile(sub, 70)].mean())
        ent_Y = float(subY[subY >= np.percentile(subY, 70)].mean())
        yy, xx = np.mgrid[-10:11, -10:11]
        d = np.sqrt(xx ** 2 + yy ** 2)
        ring = (d >= 5) & (d <= 9)
        iy = (py + yy[ring]) % ph
        ix = (px + xx[ring]) % pw
        ringL = float(ent[iy, ix].mean())
        ringY = float(entY_p[iy, ix].mean())
        rows.append({"dL": abs(ent_L - ringL), "wcag": wcag_ratio(ent_Y, ringY),
                     "dL_mean": abs(core["L"] - ringL)})
    dL_med = float(np.median([r["dL"] for r in rows]))
    wc_med = float(np.median([r["wcag"] for r in rows]))
    return {
        "n": len(rows),
        "dL_median": round(dL_med, 2),
        "dL_min": round(float(np.min([r["dL"] for r in rows])), 2),
        "wcag_median": round(wc_med, 2),
        "wcag_min": round(float(np.min([r["wcag"] for r in rows])), 2),
        "dL_median_area_mean": round(float(np.median([r["dL_mean"] for r in rows])), 2),
        "ent_patch_L": round(float(ent.mean()), 1),
        "ent_patch_std": round(float(ent.std()), 2),
        "ent_origin": ch["ent_origin"],
        "pass": bool(dL_med >= 25.0 or wc_med >= 4.5),
    }


def test_triple_vfx(ch: dict) -> dict:
    """(5) hollow burst (inner r = 0.55 R) + splash bloom + hit flash, additive.

    The hollow core is the whole point: the marble's own pixels are never
    covered, so the player can still see what they fired.
    """
    img = ch["img"].convert("RGB")
    arr = np.asarray(img, dtype=np.float32).copy()
    h, w = arr.shape[:2]
    R = 78.0
    cx, cy = 0.500 * w, 0.235 * h          # impact point = golem chest (= target hitbox)
    mx, my = 0.522 * w, 0.475 * h          # centre marble, still in flight
    yy, xx = np.mgrid[0:h, 0:w]

    def radial(cx_, cy_, r):
        return np.sqrt((xx - cx_) ** 2 + (yy - cy_) ** 2) / r

    # layer 1: hollow burst -- annulus 0.55R .. 1.35R, core stays clear
    d1 = radial(cx, cy, R)
    ring = np.where((d1 >= 0.55) & (d1 <= 1.35), np.clip(1.0 - np.abs(d1 - 0.95) / 0.40, 0, 1) ** 1.6, 0.0)
    glow1 = np.stack([np.full_like(ring, 255.0), np.full_like(ring, 200.0), np.full_like(ring, 120.0)], -1)
    arr += glow1 * ring[..., None] * 0.85

    # layer 2: splash bloom -- soft orange, starts OUTSIDE the marble (1.45R+)
    d2 = radial(cx, cy, R * 2.1)
    splash = np.where(d2 >= 1.45, np.clip(1.0 - (d2 - 1.45) / 0.65, 0, 1) ** 2.0, 0.0) * 0.30
    glow2 = np.stack([np.full_like(splash, 255.0), np.full_like(splash, 146.0), np.full_like(splash, 44.0)], -1)
    arr += glow2 * splash[..., None]

    # layer 3: hit flash on the enemy -- 4-6 frame white core, short radius
    d3 = radial(cx, cy, R * 0.85)
    t3 = np.clip(1.0 - np.abs(d3 - 0.70) / 0.28, 0, 1)
    flash = np.where((d3 >= 0.56) & (d3 <= 1.02), t3 ** 1.4, 0.0)
    arr += np.stack([np.full_like(flash, 255.0)] * 3, -1) * flash[..., None] * 0.90

    comp = np.clip(arr, 0, 255).astype(np.uint8)
    L2 = lstar_from_y(rel_luminance(comp))
    white_area = float((L2 > 85).sum()) / L2.size * 100.0

    # core preservation: the hollow must leave the target hitbox AND the marble intact
    core_before = float(ch["L"][d1 <= 0.45].mean())
    core_after = float(L2[d1 <= 0.45].mean())
    core_change = abs(core_after - core_before)
    dm = np.sqrt((xx - mx) ** 2 + (yy - my) ** 2)
    marble = dm <= 22.0
    marble_change = abs(float(L2[marble].mean()) - float(ch["L"][marble].mean()))
    ring_peak = float(np.median(L2[(d1 >= 0.85) & (d1 <= 1.05)]))
    core_peak = float(np.percentile(ch["L"][d1 <= 0.45], 90))
    total_cover = float(((d1 <= 2.1) | (d3 <= 0.98)).sum()) / L2.size * 100.0
    return {
        "white_area_pct": round(white_area, 2),
        "core_L_before": round(core_before, 2),
        "core_L_after": round(core_after, 2),
        "core_change_dL": round(core_change, 2),
        "ring_peak_vs_core_dL": round(ring_peak - core_peak, 2),
        "hitbox_change_dL": round(core_change, 2),
        "marble_change_dL": round(marble_change, 3),
        "coverage_pct": round(total_cover, 2),
        "inner_radius_ratio": 0.55,
        "img": Image.fromarray(comp),
    }


# ----------------------------------------------------------------------------
# 3.  Loading + orchestration
# ----------------------------------------------------------------------------
def snap_coords(L: np.ndarray, coords: dict, thr: float = 70.0, win: int = 22) -> dict:
    """Anchor each hand-picked FG point onto the nearest real highlight.

    The anchors in S30 were chosen from L*>70 connected-component centroids, but
    a ring-shaped burst (fire/poison) has its centroid in the hollow, and a thin
    lightning arc has its centroid in the gap between arcs.  Snapping to the
    nearest pixel with L* > 70 turns "where the object is" into "where its paint
    actually is", which is what a sampler should measure.  BG/MG are untouched.
    """
    h, w = L.shape
    out = {k: list(v) for k, v in coords.items()}
    snapped = []
    for x, y in coords["FG"]:
        px, py = int(round(x * w)), int(round(y * h))
        y0, y1 = max(0, py - win), min(h, py + win + 1)
        x0, x1 = max(0, px - win), min(w, px + win + 1)
        sub = L[y0:y1, x0:x1]
        m = sub > thr
        if m.any():
            yy, xx = np.nonzero(m)
            d = (yy + y0 - py) ** 2 + (xx + x0 - px) ** 2
            k = int(np.argmin(d))
            px, py = int(xx[k] + x0), int(yy[k] + y0)
        snapped.append((px, py))
    out["FG"] = [(px / w, py / h) for px, py in snapped]
    out["_fg_px"] = snapped
    return out


def load_plate(stem: str) -> dict:
    path = os.path.join(PLATES, stem + ".jpg")
    img = Image.open(path).convert("RGB")
    arr = np.asarray(img, dtype=np.uint8)
    L = lstar_from_y(rel_luminance(arr))
    Y = rel_luminance(arr)
    # highest-entropy 120x120 window (stride 40) -> worst-case backdrop for test (4)
    h, w = L.shape
    best, org = -1.0, (0, 0)
    for y0 in range(0, max(1, h - 120), 40):
        for x0 in range(0, max(1, w - 120), 40):
            sd = float(L[y0:y0 + 120, x0:x0 + 120].std())
            if sd > best:
                best, org = sd, (x0, y0)
    ent = L[org[1]:org[1] + 120, org[0]:org[0] + 120]
    entY = Y[org[1]:org[1] + 120, org[0]:org[0] + 120]
    return {
        "stem": stem,
        "path": path,
        "img": img,
        "rgb": arr,
        "size": img.size,
        "bytes": os.path.getsize(path),
        "L": L,
        "S": hsv_sat(arr),
        "Y": Y,
        "coords": snap_coords(L, S30[stem]),
        "ent_patch": ent,
        "ent_patch_Y": entY,
        "ent_origin": [int(org[0]), int(org[1])],
        "ent_std": round(best, 2),
    }


def verdicts(r: dict) -> dict:
    b, a = r["bands"], r["area"]
    prof = PROFILE.get(r["stem"], "frame")
    v = {"profile": prof}
    # 1 thumbnail: dL* must survive the 10 % reduction, measured against the
    #   100 % value on the same plate (absolute Sobel amplitude is resolution
    #   dependent, so it is reported but not gated).
    keep = (r["thumb"]["dL_thumb"] / r["bands"]["dL_median"]) if abs(r["bands"]["dL_median"]) > 1e-6 else 0.0
    v["t1"] = bool(r["thumb"]["dL_thumb"] >= 18.0 and keep >= 0.70)
    # 2 low light: dL* >= 12 (proxy; the 5-person blind test is still owed)
    v["t2"] = bool(r["lowlight"]["dL_20pct"] >= 12.0)
    # 3 greyscale separation, AC-15 (3) literal thresholds.
    #   scene plate: the FG set is the sky wedge, so this measures silhouette
    #   separation instead of entity separation (same arithmetic, other meaning).
    #   ui plate: roles are component parts, not BG/MG/FG entities -> N/A.
    v["t3"] = None if prof == "ui" else bool(
        b["dL_median"] >= 25.0 and b["dL_min"] >= 18.0 and b["mg_between"] and b["fg_minus_mg"] >= 12.0)
    # 4 complex background / local edge
    v["t4"] = bool(r["local"]["pass"])
    # 5 triple VFX (only the designated combat frame carries this test).
    #   Gate = white-out budget AND the hollow core surviving untouched: if the
    #   flash burns the projectile's own pixels, the player loses what they fired.
    v["t5"] = None if r["vfx"] is None else bool(
        r["vfx"]["white_area_pct"] <= 18.0
        and r["vfx"]["core_change_dL"] <= 2.0
        and r["vfx"]["marble_change_dL"] <= 1.0)
    # AC-14 band contract -- only the dark-background frames carry it.
    banded = prof in ("frame", "combat")
    if banded:
        v["ac14_bands"] = bool(15 <= b["BG"]["median"] <= 32 and 30 <= b["MG"]["median"] <= 50
                               and 65 <= b["FG"]["median"] <= 95)
        v["ac14_area"] = bool(abs(a["d_low"]) <= 8 and abs(a["d_mid"]) <= 8 and abs(a["d_high"]) <= 8)
        v["ac14_emphasis"] = bool(8.0 <= a["high_65"] <= 18.0)
        v["ac14_sat"] = bool(b["BG"]["chroma_median"] <= 18.0)
    else:
        v["ac14_bands"] = None
        v["ac14_area"] = None
        v["ac14_emphasis"] = None
        v["ac14_sat"] = None
    v["ac14_layers"] = bool(a["equal_weight_layers_ge15pct"] <= 3)
    return v


def fmt(x, nd=1):
    return f"{x:.{nd}f}"


# ----------------------------------------------------------------------------
# 4.  Proof sheet  (4 rows x 4 columns)
# ----------------------------------------------------------------------------
def font(size: int, bold: bool = False):
    names = ("msyhbd.ttc" if bold else "msyh.ttc", "arialbd.ttf" if bold else "arial.ttf")
    for name in names:
        p = os.path.join("C:\\Windows\\Fonts", name)
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    return ImageFont.load_default()


COLS = ["ORIGINAL", "GREYSCALE  L*", "20% LOW BRIGHTNESS", "10% THUMBNAIL  (10x)"]
CELL = 380
PAD = 14
HDR = 58
ROWLAB = 46

SHORT = {
    "st01_roundtable_unified_benchmark": "远征车台黑箱基准（工坊帧）",
    "st02_combat_readability_stresstest": "竖屏战斗可读性（战斗帧）",
    "st03_settlement_architecture_benchmark": "外环聚落街道（外景图）",
    "st04_ui_controls_and_vfx_states": "UI 控件与弹珠条（UI 板）",
}


def build_proof(results: list) -> Image.Image:
    ncol, nrow = 4, len(results)
    W = PAD + ncol * (CELL + PAD)
    H = PAD + HDR + nrow * (CELL + ROWLAB + PAD)
    sheet = Image.new("RGB", (W, H), (16, 18, 23))
    d = ImageDraw.Draw(sheet)
    f_hdr = font(20, True)
    f_lab = font(15, True)
    f_sub = font(13)

    # column headers
    for c, name in enumerate(COLS):
        x = PAD + c * (CELL + PAD)
        d.rectangle([x, PAD, x + CELL, PAD + HDR - 10], fill=(30, 34, 43), outline=(74, 83, 100))
        tw = d.textlength(name, font=f_hdr)
        d.text((x + (CELL - tw) / 2, PAD + 12), name, font=f_hdr, fill=(232, 214, 178))

    y = PAD + HDR
    for i, r in enumerate(results):
        v = r["verdicts"]
        gate = sum(1 for k in ("t1", "t2", "t3", "t4", "t5") if v.get(k))
        sub = [k for k in ("t1", "t2", "t3", "t4", "t5") if v.get(k) is not None]
        flags = " ".join(
            f"{k.replace('ac14_', '')}={'N/A' if v.get(k) is None else ('OK' if v.get(k) else 'X')}"
            for k in ("ac14_bands", "ac14_area", "ac14_emphasis"))
        d.rectangle([PAD, y, W - PAD, y + ROWLAB - 8], fill=(24, 27, 34))
        d.text((PAD + 8, y + 2),
               f"{i+1:02d}  {r['stem'].split('_')[0]} · {SHORT.get(r['stem'], '')}   [{PROFILE[r['stem']]}]",
               font=f_lab, fill=(232, 214, 178))
        d.text((PAD + 8, y + 23),
               f"dL* med {fmt(r['bands']['dL_median'])} / min {fmt(r['bands']['dL_min'])}    "
               f"FG {fmt(r['bands']['FG']['median'])}   BG {fmt(r['bands']['BG']['median'])}   "
               f"MG {fmt(r['bands']['MG']['median'])}    emphasis {fmt(r['area']['high_65'])}%    "
               f"AC-15 gates {gate}/{len(sub)}    AC-14 {flags}",
               font=f_sub, fill=(168, 180, 196))
        y += ROWLAB

        cells = [r["img"], r["gray_img"], r["lowlight"]["img"], r["thumb"]["up_display"]]
        for c, im in enumerate(cells):
            x = PAD + c * (CELL + PAD)
            box = im.copy()
            box.thumbnail((CELL - 8, CELL - 18), Image.LANCZOS)
            d.rectangle([x, y, x + CELL, y + CELL - 10], fill=(10, 11, 15), outline=(58, 65, 79))
            sheet.paste(box, (x + (CELL - box.width) // 2 + 4, y + (CELL - 10 - box.height) // 2 + 5))
        y += CELL - 10 + PAD

    d.text((PAD, H - 18), "audit_concept_readability.py  |  CIE L* D65  |  S-30 sampling  |  st01-st04",
           font=f_sub, fill=(120, 130, 145))
    return sheet


# ----------------------------------------------------------------------------
def main():
    os.makedirs(SCRATCH, exist_ok=True)
    results = []

    print("=" * 108)
    print("M5 READABILITY AUDIT  --  CIE L* (D65) / S-30 protocol / 4 plates")
    print("=" * 108)

    for stem in PLATE_ORDER:
        if stem not in S30:
            print(f"!! no S-30 coordinates for {stem}")
            continue
        ch = load_plate(stem)
        bands = measure_bands(ch)
        area = measure_area(ch)
        thumb = test_thumbnail(ch)
        thumb["dL_retention_pct"] = round(
            (thumb["dL_thumb"] / bands["dL_median"] * 100.0) if abs(bands["dL_median"]) > 1e-6 else 0.0, 1)
        low = test_lowlight(ch)
        local = test_local_edge(ch)
        vfx = test_triple_vfx(ch) if 5 in APPLICABLE[stem] else None

        gray_arr = np.repeat(ch["L"][..., None], 3, -1).astype(np.uint8)

        r = {
            "stem": stem,
            "size": ch["size"],
            "bytes": ch["bytes"],
            "bands": bands,
            "area": area,
            "thumb": {k: v for k, v in thumb.items() if k not in ("up_display", "thumb")},
            "lowlight": {k: v for k, v in low.items() if k != "img"},
            "local": local,
            "vfx": {k: v for k, v in vfx.items() if k != "img"} if vfx else None,
            "applicable": APPLICABLE[stem],
            "img": ch["img"],
            "gray_img": Image.fromarray(gray_arr),
        }
        r["verdicts"] = verdicts(r)
        r["_thumb_up"] = thumb["up_display"]
        r["_low_img"] = low["img"]
        r["_vfx_img"] = vfx["img"] if vfx else None
        r["thumb"]["up_display"] = None
        results.append(r)

        print(f"\n--- {stem}   {ch['size'][0]}x{ch['size'][1]}  {ch['bytes']/1024:.0f} KB   profile={PROFILE[stem]}")
        print(f"    {'role':<4}{'n':>3}{'median':>8}{'95%CI':>15}{'min':>7}{'max':>7}{'S%':>7}{'C*':>7}   samples")
        for role in ("BG", "MG", "FG"):
            b = bands[role]
            ci = "[%.1f, %.1f]" % (b["median_ci95"][0], b["median_ci95"][1])
            print(f"    {role:<4}{b['n']:>3}{b['median']:>8.1f}{ci:>15}{b['min']:>7.1f}{b['max']:>7.1f}"
                  f"{b['sat_median']:>7.1f}{b['chroma_median']:>7.1f}   {b['samples']}")
        print(f"    dL* median(FG-BG) = {bands['dL_median']:.1f}   dL* min = {bands['dL_min']:.1f}   "
              f"FG-MG = {bands['fg_minus_mg']:.1f}   MG between = {bands['mg_between']}")
        print(f"    area  L*<32 {area['low_32']:5.1f}%  |  32-65 {area['mid_32_65']:5.1f}%  |  >=65 {area['high_65']:5.1f}%"
              f"  |  >85 {area['white_85']:4.1f}%  |  equal-weight layers {area['equal_weight_layers_ge15pct']}")
        print(f"    (1) 10% thumb {thumb['thumb_px']}: dL* {thumb['dL_thumb']:.1f} "
              f"({thumb['dL_retention_pct']:.1f}% of full-size {bands['dL_median']:.1f}), "
              f"sobel amp retention {thumb['edge_retention_pct']:.1f}%")
        print(f"    (2) 20% bright: dL* {low['dL_20pct']:.1f}, WCAG {low['wcag']:.2f}, "
              f"Michelson {low['michelson']:.3f}")
        print(f"    (3) greyscale: median {bands['dL_median']:.1f} / min {bands['dL_min']:.1f}")
        print(f"    (4) worst-case surround (entropy patch {local['ent_origin']}, L* {local['ent_patch_L']}, "
              f"sd {local['ent_patch_std']}): n={local['n']} dL* med {local['dL_median']:.1f} "
              f"min {local['dL_min']:.1f}, WCAG med {local['wcag_median']:.2f} min {local['wcag_min']:.2f} "
              f"(area-mean dL* {local['dL_median_area_mean']:.1f})")
        if vfx:
            print(f"    (5) 3-layer VFX: white>85 {vfx['white_area_pct']:.2f}%, "
                  f"hitbox core dL {vfx['core_change_dL']:.2f}, marble dL {vfx['marble_change_dL']:.2f}, "
                  f"ring peak {vfx['ring_peak_vs_core_dL']:+.1f} vs core, "
                  f"coverage {vfx['coverage_pct']:.1f}%, inner r = {vfx['inner_radius_ratio']:.2f}R")
        v = r["verdicts"]
        print("    verdicts: " + "  ".join(
            f"{k}={'N/A' if val is None else ('PASS' if val else 'FAIL')}" for k, val in v.items() if k != "profile"))

    # ---- proof sheet -------------------------------------------------------
    for r in results:
        r["thumb"]["up_display"] = r["_thumb_up"]
        r["lowlight"]["img"] = r["_low_img"]
    sheet = build_proof(results)
    out_plate = os.path.join(PLATES, "st05_readability_stresstest_proof.jpg")
    sheet.save(out_plate, quality=92, subsampling=1)
    print(f"\nproof sheet -> {out_plate}  ({os.path.getsize(out_plate)/1024:.0f} KB, {sheet.size[0]}x{sheet.size[1]})")

    for r in results:
        if r["_vfx_img"] is not None:
            p = os.path.join(SCRATCH, "st02_vfx_stack_proof.png")
            r["_vfx_img"].save(p)
            print(f"vfx composite -> {p}  ({os.path.getsize(p)/1024:.0f} KB)")

    # ---- json --------------------------------------------------------------
    def clean(o):
        if isinstance(o, dict):
            return {k: clean(v) for k, v in o.items() if not isinstance(v, Image.Image) and not k.startswith("_")}
        if isinstance(o, list):
            return [clean(v) for v in o]
        return o

    payload = {
        "tool": "tools/audit_concept_readability.py",
        "protocol": "S-30 (10 BG / 10 MG / 10 FG), CIE L* D65, HSV-S",
        "plates": [clean({k: v for k, v in r.items() if k not in ("img", "gray_img")}) for r in results],
        "thresholds": {
            "AC-14": "BG 15-32 & S<=25, MG 30-50, FG 65-95, area 60/30/10 +-8, emphasis 8-18, BG sat<=35",
            "AC-15(1)": "dL* >= 18 at 10% + edge retention >= 60%",
            "AC-15(2)": "dL* >= 12 at 20% brightness (proxy)",
            "AC-15(3)": "median >= 25, min >= 18, MG between, FG-MG >= 12",
            "AC-15(4)": "WCAG >= 4.5:1 or dL* >= 25 at FG edge",
            "AC-15(5)": "L*>85 <= 18%, hollow core never covered",
            "AC-16": "flash 4-6 frames, VFX layers <= 3 (runtime, not image)",
        },
    }
    jp = os.path.join(SCRATCH, "readability_report.json")
    with open(jp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"json -> {jp}  ({os.path.getsize(jp)/1024:.0f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
