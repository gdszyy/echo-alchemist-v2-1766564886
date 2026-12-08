#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
scripts/make_workshop_table_cutout.py
Echo Alchemist V2 / Ver 17.0 B3 — 工坊圆桌「中景台面」无损抠图生成器

用途
----
把 9:16 全屏写实底图 `assets/pixel-production/workshop_roundtable_hero_9x16.png`
(780 x 1688 RGBA, 即 390 x 844 @2x) 里的 **中景圆桌带**（分馏仪 / 熔炉 / 铁砧 /
左侧齿轮墙 / 右侧拱窗与提灯）抠成一张底部贴边的透明 PNG：

    assets/pixel-production/workshop_table_cutout.png

为什么需要它
------------
工坊大厅不再使用「实心暗石壁 + 390x844 固定盒子等比缩放」，
而是把真实战斗画布透出来，只把「圆桌 + 三件器物」作为中景剪影压在画面下部。
因此需要一张：顶部暗穹顶背景柔和消失、底部纯黑死区柔和消失、
但绿色药液 / 红铜曲颈管 / 熔炉火光 / 紫烟 / 铁砧 / 烛火 / 拱窗轮廓 100% 饱和不残缺的抠图。

算法（全部可从文件内常量复核，无随机、无外部依赖）
------------------------------------------------
1. 逐行亮度剖面：`frac(luma > 40)` 做 11 行滑动平均，得到「有内容行」；
   - 首个连续 20 行 > 0.06 的行 = 中景内容顶（约 y 805）
   - 最后一个 > 0.02 的行 = 中景内容底（约 y 1189）
   - 顶边 `content_top - TOP_MARGIN(170)`：多留出远景拱窗 / 吊链 + 羽化空间
   - 底边 `content_bottom + BOTTOM_MARGIN(18)`：吃掉桌沿最后一圈亮边
2. Alpha 羽化 = 三条因子相乘：
   a) 顶部垂直羽化 `smoothstep(0, 58, y)`（贴页面顶部不留硬边）
   b) 底部垂直羽化 `1 - smoothstep(H-98, H, y)`（吃掉纯黑死区）
   c) 暗度键控：先对亮度做 7x7 max-filter 得到 `structure`（结构光晕），
      再 `smoothstep(20, 46, structure)` —— 平坦暗背景（穹顶石壁均值 ~18）被键掉，
      而任何有轮廓的东西（拱窗石缝、铜管高光、紫烟边缘、烛焰）保留；
      该键控只在「上 22%」与「下 28%」两条垂直权重带内生效（`w = max(w_top, w_bot)`），
      中景三件器物所在的 y 区间 weight=0 ⇒ 100% 不透明、绝不被压暗。
3. 输出 RGBA PNG（colorType=6，与 workshop_table/prop_*.png 同规范）。

运行
----
    python scripts/make_workshop_table_cutout.py            # 生成正式资产
    python scripts/make_workshop_table_cutout.py --preview  # 额外输出合成预览图
"""

from __future__ import annotations

import argparse
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_REL = 'assets/pixel-production/workshop_roundtable_hero_9x16.png'
OUT_REL = 'assets/pixel-production/workshop_table_cutout.png'

# ---- 内容带检测 ----
LUMA_CONTENT = 40.0        # 判定「有内容」的亮度阈值
SMOOTH_ROWS = 11           # 逐行比例滑动平均窗口
TOP_FRAC = 0.08            # 内容顶：连续行比例阈值
BOTTOM_FRAC = 0.02         # 内容底：最后一行比例阈值
TOP_MARGIN = 170           # 顶边额外留白（远景拱窗 / 吊链 / 羽化空间）
BOTTOM_MARGIN = 18         # 底边收边

# ---- Alpha 羽化 ----
TOP_FADE = 58              # 顶部垂直羽化像素
BOTTOM_FADE = 98           # 底部垂直羽化像素
STRUCT_RADIUS = 7          # 结构光晕 max-filter 半径（奇数）
DARK_LO = 20.0             # 暗度键控下界（<= 视为纯背景）
DARK_HI = 46.0             # 暗度键控上界（>= 视为结构，全保留）
TOP_WEIGHT_SPAN = 0.22     # 顶部暗度键控生效区间（占裁切高比例）
BOTTOM_WEIGHT_START = 0.72  # 底部暗度键控生效起点


def _smoothstep(edge0: float, edge1: float, x: np.ndarray | float):
    span = max(1e-6, float(edge1) - float(edge0))
    t = np.clip((np.asarray(x, dtype=np.float32) - float(edge0)) / span, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _luma(rgba: np.ndarray) -> np.ndarray:
    return (0.2126 * rgba[..., 0] + 0.7152 * rgba[..., 1] + 0.0722 * rgba[..., 2]).astype(np.float32)


def detect_content_band(luma: np.ndarray) -> tuple[int, int, int, int]:
    """返回 (band_top, band_bottom, content_top, content_bottom)。"""
    h = luma.shape[0]
    frac = (luma > LUMA_CONTENT).mean(axis=1)
    kernel = np.ones(SMOOTH_ROWS, dtype=np.float32) / SMOOTH_ROWS
    smooth = np.convolve(frac, kernel, mode='same')

    content_top = None
    for y in range(int(h * 0.3), h - 30):
        if smooth[y] > TOP_FRAC and bool((smooth[y:y + 20] > TOP_FRAC * 0.75).all()):
            content_top = y
            break
    if content_top is None:
        content_top = int(h * 0.46)

    content_bottom = None
    for y in range(h - 1, int(h * 0.4), -1):
        if smooth[y] > BOTTOM_FRAC:
            content_bottom = y
            break
    if content_bottom is None:
        content_bottom = int(h * 0.70)

    band_top = max(0, content_top - TOP_MARGIN)
    band_bottom = min(h, content_bottom + BOTTOM_MARGIN)
    return band_top, band_bottom, content_top, content_bottom


def build_cutout(preview: bool = False) -> dict:
    src_path = os.path.join(ROOT, SRC_REL)
    out_path = os.path.join(ROOT, OUT_REL)

    src = Image.open(src_path).convert('RGBA')
    arr = np.asarray(src).astype(np.float32)
    luma = _luma(arr)

    band_top, band_bottom, content_top, content_bottom = detect_content_band(luma)
    crop = src.crop((0, band_top, src.width, band_bottom))
    work = np.asarray(crop).astype(np.float32)
    crop_luma = _luma(work)
    h, w = crop_luma.shape

    # 结构光晕：任何边缘 / 高光 / 火焰都会在 7x7 邻域里留下高亮，
    # 平坦的暗石壁背景则不会 ⇒ 键控只吃掉「没有结构的暗」。
    struct = np.asarray(
        Image.fromarray(np.clip(crop_luma, 0, 255).astype(np.uint8), 'L')
        .filter(ImageFilter.MaxFilter(STRUCT_RADIUS))
    ).astype(np.float32)

    ys = np.arange(h, dtype=np.float32)[:, None]
    fade_top = _smoothstep(0, TOP_FADE, ys)
    fade_bottom = 1.0 - _smoothstep(h - BOTTOM_FADE, h, ys)
    keep_lum = _smoothstep(DARK_LO, DARK_HI, struct)

    top_weight = np.clip(1.0 - ys / max(1.0, h * TOP_WEIGHT_SPAN), 0.0, 1.0)
    bottom_weight = np.clip((ys - h * BOTTOM_WEIGHT_START) / max(1.0, h * (1.0 - BOTTOM_WEIGHT_START)), 0.0, 1.0)
    weight = np.maximum(top_weight, bottom_weight)

    alpha = fade_top * fade_bottom * (1.0 - weight * (1.0 - keep_lum))
    alpha = np.clip(alpha, 0.0, 1.0)

    work[..., 3] = alpha * 255.0
    out_img = Image.fromarray(np.clip(work, 0, 255).astype(np.uint8), 'RGBA')
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out_img.save(out_path, optimize=True)

    stats = {
        'source': SRC_REL,
        'source_size': (src.width, src.height),
        'content_top': content_top,
        'content_bottom': content_bottom,
        'crop_box': (0, band_top, src.width, band_bottom),
        'out_rel': OUT_REL,
        'out_size': out_img.size,
        'bytes': os.path.getsize(out_path),
        'alpha_mean': float(alpha.mean()),
        'alpha_zero_ratio': float((alpha < 1.0 / 255.0).mean()),
        'alpha_full_ratio': float((alpha > 254.0 / 255.0).mean()),
    }

    if preview:
        # 预览图只是自检产物，绝不写入 assets（资产目录只允许正式抠图落盘）
        import tempfile
        preview_path = os.path.join(tempfile.gettempdir(), 'workshop_table_cutout_preview.png')
        bg = Image.new('RGBA', out_img.size, (22, 12, 16, 255))
        bg.alpha_composite(out_img)
        bg.convert('RGB').save(preview_path)
        stats['preview'] = preview_path.replace('\\', '/')

    return stats


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='生成工坊圆桌中景台面抠图')
    parser.add_argument('--preview', action='store_true', help='额外输出暗底合成预览 PNG')
    args = parser.parse_args(argv)

    stats = build_cutout(preview=args.preview)
    print('[make_workshop_table_cutout] source   : %s %dx%d' % (stats['source'], *stats['source_size']))
    print('[make_workshop_table_cutout] content  : y %d .. %d' % (stats['content_top'], stats['content_bottom']))
    print('[make_workshop_table_cutout] crop box : %s -> %dx%d' % (str(stats['crop_box']), *stats['out_size']))
    print('[make_workshop_table_cutout] output   : %s (%d B)' % (stats['out_rel'], stats['bytes']))
    print('[make_workshop_table_cutout] feather  : top=%dpx bottom=%dpx struct=%dx%d dark=[%.0f,%.0f] wtop=%.0f%% wbot=%.0f%%'
          % (TOP_FADE, BOTTOM_FADE, STRUCT_RADIUS, STRUCT_RADIUS, DARK_LO, DARK_HI,
             TOP_WEIGHT_SPAN * 100, (1.0 - BOTTOM_WEIGHT_START) * 100))
    print('[make_workshop_table_cutout] alpha    : mean=%.3f fully-transparent=%.1f%% fully-opaque=%.1f%%'
          % (stats['alpha_mean'], stats['alpha_zero_ratio'] * 100, stats['alpha_full_ratio'] * 100))
    if stats.get('preview'):
        print('[make_workshop_table_cutout] preview  : %s' % stats['preview'])
    return 0


if __name__ == '__main__':
    sys.exit(main())
