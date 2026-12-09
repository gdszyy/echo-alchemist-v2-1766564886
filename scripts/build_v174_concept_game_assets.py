#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
scripts/build_v174_concept_game_assets.py
Echo Alchemist V2 / Ver 17.4 — Concept Bible V2.2/V3 实机美术资产确定性管线

用途
----
从 `docs/design/concept_bible/plates/` 批量生成 Ver 17.4 全套实机资产
（严格保留 `rooms/merchant.png` 与 `workshop_table/prop_merchant.png` 原样不动）：

1. `assets/pixel-production/workshop.png` (780x1688 RGB PNG)
   - 源图 `p01_home_island.jpg` (768x1376)，带克制冷靛 `#0b0d17` 顶/底暗角压暗（对比度 >= 7:1）
2. `assets/pixel-production/workshop_roundtable_hero_9x16.png` (780x1688 RGBA PNG, minAlpha=255)
   - 源图 `st01_roundtable_unified_benchmark.jpg` (756x1344, V2.2 黑箱远征车尾工作台)
   - 保持左右三件器物全宽不裁切（780x1387 置于 y=215..1602，顶/底无缝延伸暗棚与车体阴影）
3. `assets/pixel-production/workshop_table_cutout.png` (780x692 RGBA PNG, colorType=6)
   - 从上述 780x1688 无损抠出下半部手推车尾板工作台与三件黑箱仪器带（y=765..1457, ~45.3%..86.3%），
     顶部/底部结构感知柔羽，三件黑箱仪器本体 100% 饱和不透明，满足 validate_v170 C4.1
4. `assets/pixel-production/workshop_table/{table_counter,prop_fractionator,prop_furnace,prop_anvil}.png`
   - 从 `st01` 精准轮廓裁切与柔边抠图，满足 validate_v163:115-130：
     RGBA colorType=6、alpha(0,0)===0、400 B < size < 81,920 B (80 KB)
5. `assets/pixel-production/rooms/{foundry,relic,archive,observatory,training}.png` (540x720 RGB PNG)
   - 分别裁自 `p02_selection1_case`, `v3_09` 第4列, `v3_05` 底部 3x3 主板, `v3_07` 第4列, `st03`，
     带克制冷靛顶/底压暗渐变、零蓝图标题文字穿帮

运行
----
    python scripts/build_v174_concept_game_assets.py
    python scripts/build_v174_concept_game_assets.py --preview   # 额外输出自检拼图到系统临时目录
"""

from __future__ import annotations

import argparse
import os
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLATES_DIR = os.path.join(ROOT, 'docs', 'design', 'concept_bible', 'plates')
PROD_DIR = os.path.join(ROOT, 'assets', 'pixel-production')

INDIGO_DARK = (11, 13, 23)  # #0b0d17


def _smoothstep(edge0: float, edge1: float, x: np.ndarray | float) -> np.ndarray:
    span = max(1e-6, float(edge1) - float(edge0))
    t = np.clip((np.asarray(x, dtype=np.float32) - float(edge0)) / span, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _apply_vertical_indigo_vignette(
    img: Image.Image,
    top_end_frac: float,
    top_strength: float,
    bot_start_frac: float,
    bot_strength: float,
    color: tuple[int, int, int] = INDIGO_DARK,
) -> Image.Image:
    """在图片顶部与底部叠加克制的冷靛暗影渐变，保护前景 UI 对比度。"""
    arr = np.asarray(img.convert('RGB'), dtype=np.float32)
    h, _w, _ = arr.shape
    ys = np.arange(h, dtype=np.float32)[:, None, None]

    top_t = 1.0 - _smoothstep(0.0, h * top_end_frac, ys)
    bot_t = _smoothstep(h * bot_start_frac, float(h), ys)
    tint = np.clip(top_t * top_strength + bot_t * bot_strength, 0.0, 0.92)

    bg = np.array(color, dtype=np.float32).reshape(1, 1, 3)
    out = arr * (1.0 - tint) + bg * tint
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGB')


def _extend_vertical_seamlessly(
    band: Image.Image,
    canvas_h: int,
    paste_y: int,
    top_tint_color: tuple[int, int, int] = (12, 13, 20),
    bot_tint_color: tuple[int, int, int] = (7, 6, 11),
) -> Image.Image:
    """将全宽图 band (w x bh) 无缝放入 (w x canvas_h) 的 paste_y 位置，以边缘均色渐变延展，零拉丝零折痕。"""
    w, bh = band.size
    src = np.asarray(band.convert('RGB'), dtype=np.float32)
    out = np.zeros((canvas_h, w, 3), dtype=np.float32)
    end_y = paste_y + bh
    out[paste_y:end_y] = src

    if paste_y > 0:
        edge = band.crop((0, 0, w, min(28, bh))).filter(ImageFilter.GaussianBlur(radius=42))
        edge_row = np.asarray(edge, dtype=np.float32).mean(axis=0, keepdims=True)  # (1, w, 3)
        t = _smoothstep(0.0, float(paste_y), np.arange(paste_y, dtype=np.float32)[:, None, None])
        c = np.array(top_tint_color, dtype=np.float32).reshape(1, 1, 3)
        out[:paste_y] = c * (1.0 - t) + edge_row * t
        # 在图面顶边内侧 34px 做渐入融合，抹平接缝
        fade_in = min(34, bh)
        fi_t = _smoothstep(0.0, float(fade_in), np.arange(fade_in, dtype=np.float32)[:, None, None])
        out[paste_y:paste_y + fade_in] = edge_row * (1.0 - fi_t) + src[:fade_in] * fi_t

    bot_h = canvas_h - end_y
    if bot_h > 0:
        edge = band.crop((0, max(0, bh - 28), w, bh)).filter(ImageFilter.GaussianBlur(radius=42))
        edge_row = np.asarray(edge, dtype=np.float32).mean(axis=0, keepdims=True)
        t = _smoothstep(0.0, float(bot_h), np.arange(bot_h, dtype=np.float32)[:, None, None])
        c = np.array(bot_tint_color, dtype=np.float32).reshape(1, 1, 3)
        out[end_y:] = edge_row * (1.0 - t) + c * t
        fade_out = min(34, bh)
        fo_t = 1.0 - _smoothstep(0.0, float(fade_out), np.arange(fade_out, dtype=np.float32)[:, None, None])
        out[end_y - fade_out:end_y] = edge_row * (1.0 - fo_t) + src[-fade_out:] * fo_t

    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGB')


def build_home_workshop() -> dict:
    """1. 首页 #phase-meta 底图 workshop.png (780x1688 RGB PNG)."""
    src_path = os.path.join(PLATES_DIR, 'p01_home_island.jpg')
    out_path = os.path.join(PROD_DIR, 'workshop.png')
    im = Image.open(src_path).convert('RGB')  # 768 x 1376

    # 目标比例 780/1688 = 0.462085 -> 高 1376 时取宽 636px 居中（完整保留双烟囱工坊/风车/双叉塔/栈桥）
    crop_w = int(round(im.height * 780.0 / 1688.0))
    left = (im.width - crop_w) // 2
    cropped = im.crop((left, 0, left + crop_w, im.height))
    resized = cropped.resize((780, 1688), Image.Resampling.LANCZOS)
    resized = ImageEnhance.Contrast(resized).enhance(1.04)
    resized = ImageEnhance.Sharpness(resized).enhance(1.08)

    # 顶部标题区与底部按钮区克制冷靛暗角，确保金字与按钮对比度 >= 7:1
    final_img = _apply_vertical_indigo_vignette(
        resized,
        top_end_frac=0.28,
        top_strength=0.62,
        bot_start_frac=0.66,
        bot_strength=0.72,
    )
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    final_img.save(out_path, format='PNG', optimize=True)
    return {
        'rel': 'assets/pixel-production/workshop.png',
        'size': final_img.size,
        'mode': final_img.mode,
        'bytes': os.path.getsize(out_path),
    }


def build_roundtable_hero_and_cutout() -> tuple[dict, dict, Image.Image]:
    """2. 圆桌 V2 底图 workshop_roundtable_hero_9x16.png 与中景抠图 workshop_table_cutout.png."""
    src_path = os.path.join(PLATES_DIR, 'st01_roundtable_unified_benchmark.jpg')
    hero_path = os.path.join(PROD_DIR, 'workshop_roundtable_hero_9x16.png')
    cutout_path = os.path.join(PROD_DIR, 'workshop_table_cutout.png')

    src = Image.open(src_path).convert('RGB')  # 756 x 1344
    scaled_h = int(round(src.height * (780.0 / src.width)))  # 1387
    band = src.resize((780, scaled_h), Image.Resampling.LANCZOS)
    band = ImageEnhance.Contrast(band).enhance(1.03)

    # 放到 780x1688 的 y=215..1602：顶部留棚顶暗延展，底部留车体暗延展；
    # 左右 100% 全宽不裁，完整保住左侧分馏箱摇柄与右侧角砧/淬火碗
    paste_y = 215
    hero_rgb = _extend_vertical_seamlessly(
        band, 1688, paste_y,
        top_tint_color=(11, 13, 21),
        bot_tint_color=(6, 5, 10),
    )
    hero_rgba = hero_rgb.convert('RGBA')  # minAlpha = 255
    hero_rgba.save(hero_path, format='PNG', optimize=True)

    # ---- 中景台面抠图 workshop_table_cutout.png ----
    # 挂灯下沿止于 y_src=530 -> 215 + 547 = 762，故取 y=765..1457 (45.3%..86.3%, 780x692)：
    # 顶部既不切断挂灯，又在最高排烟管(y≈884)上方留出 ~119px 柔羽空间让战场画布自然透出；
    # 三件黑箱仪器所在 y_cutout=115..575 区间 100% 饱和不透明！
    cut_top, cut_bot = 765, 1457
    crop = hero_rgba.crop((0, cut_top, 780, cut_bot))
    work = np.asarray(crop, dtype=np.float32)
    h, w, _ = work.shape
    luma = (0.2126 * work[..., 0] + 0.7152 * work[..., 1] + 0.0722 * work[..., 2]).astype(np.float32)

    struct = np.asarray(
        Image.fromarray(np.clip(luma, 0, 255).astype(np.uint8), 'L')
        .filter(ImageFilter.MaxFilter(7))
    ).astype(np.float32)

    ys = np.arange(h, dtype=np.float32)[:, None]
    # 顶部 0..108px 垂直柔羽化（在 119px 处的排烟管顶前完成过渡）
    fade_top = _smoothstep(0.0, 108.0, ys)
    # 底部最后 105px 柔化收边（落在木质车台前缘之下）
    fade_bot = 1.0 - _smoothstep(h - 105.0, float(h), ys)
    # 顶部/底部边缘地带对平坦暗背景做柔和结构键控；中间三件器物带 weight=0 => 100% 实心
    keep_lum = _smoothstep(18.0, 48.0, struct)
    top_weight = np.clip(1.0 - ys / (h * 0.20), 0.0, 1.0)
    bot_weight = np.clip((ys - h * 0.80) / (h * 0.20), 0.0, 1.0)
    weight = np.maximum(top_weight, bot_weight)

    alpha = fade_top * fade_bot * (1.0 - weight * (1.0 - keep_lum))
    alpha = np.clip(alpha, 0.0, 1.0)
    work[..., 3] = alpha * 255.0

    cutout_img = Image.fromarray(np.clip(work, 0, 255).astype(np.uint8), 'RGBA')
    cutout_img.save(cutout_path, format='PNG', optimize=True)

    hero_info = {
        'rel': 'assets/pixel-production/workshop_roundtable_hero_9x16.png',
        'size': hero_rgba.size,
        'mode': hero_rgba.mode,
        'min_alpha': int(np.asarray(hero_rgba)[..., 3].min()),
        'bytes': os.path.getsize(hero_path),
    }
    cutout_info = {
        'rel': 'assets/pixel-production/workshop_table_cutout.png',
        'size': cutout_img.size,
        'mode': cutout_img.mode,
        'crop_in_hero': (0, cut_top, 780, cut_bot),
        'alpha_mean': float(alpha.mean()),
        'alpha_full_ratio': float((alpha > 254.0 / 255.0).mean()),
        'bytes': os.path.getsize(cutout_path),
    }
    return hero_info, cutout_info, src


def _save_rgba_under_limit(img: Image.Image, out_path: str, max_bytes: int = 76 * 1024) -> tuple[int, tuple[int, int]]:
    """确保输出为 RGBA (colorType=6)、左上角 alpha(0,0)==0，且体积严格小于 max_bytes。"""
    rgba = img.convert('RGBA')
    arr = np.asarray(rgba, dtype=np.uint8).copy()
    arr[0, 0, 3] = 0
    rgba = Image.fromarray(arr, 'RGBA')
    rgba.save(out_path, format='PNG', optimize=True)
    size = os.path.getsize(out_path)

    if size <= max_bytes:
        return size, rgba.size

    # 先保原尺寸、保留精确 Alpha，用 PIL quantize 聚色再转回 RGBA（仍为 colorType=6）
    alpha_ch = rgba.getchannel('A')
    for colors in (192, 128, 96):
        q_rgb = rgba.convert('RGB').quantize(colors=colors, method=Image.Quantize.MEDIANCUT).convert('RGBA')
        q_rgb.putalpha(alpha_ch)
        q_arr = np.asarray(q_rgb, dtype=np.uint8).copy()
        q_arr[0, 0, 3] = 0
        q_img = Image.fromarray(q_arr, 'RGBA')
        q_img.save(out_path, format='PNG', optimize=True)
        size = os.path.getsize(out_path)
        if size <= max_bytes:
            return size, q_img.size

    # 极端兜底：等比微缩到满足字节预算
    cur = rgba
    for scale in (0.88, 0.78, 0.68):
        nw = max(48, int(round(cur.width * scale)))
        nh = max(48, int(round(cur.height * scale)))
        sub = rgba.resize((nw, nh), Image.Resampling.LANCZOS)
        s_arr = np.asarray(sub, dtype=np.uint8).copy()
        s_arr[0, 0, 3] = 0
        s_img = Image.fromarray(s_arr, 'RGBA')
        s_img.save(out_path, format='PNG', optimize=True)
        size = os.path.getsize(out_path)
        if size <= max_bytes:
            return size, s_img.size

    return size, cur.size


def _polygon_cutout(
    src_rgb: Image.Image,
    bbox: tuple[int, int, int, int],
    polygon: list[tuple[int, int]],
    target_w: int,
    feather_radius: float = 2.4,
) -> Image.Image:
    """按精确轮廓多边形从源图裁剪单品并做柔边透明抠图，确保四角透明（alpha(0,0)=0）。"""
    x0, y0, x1, y1 = bbox
    crop = src_rgb.crop(bbox).convert('RGBA')
    mask = Image.new('L', (x1 - x0, y1 - y0), 0)
    draw = ImageDraw.Draw(mask)
    local_poly = [(px - x0, py - y0) for (px, py) in polygon]
    draw.polygon(local_poly, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=feather_radius))

    # 外圈 2px 强制清零保证 alpha(0,0) === 0 及贴边无溢色
    m_arr = np.asarray(mask, dtype=np.uint8).copy()
    m_arr[:2, :] = 0
    m_arr[-2:, :] = 0
    m_arr[:, :2] = 0
    m_arr[:, -2:] = 0
    crop.putalpha(Image.fromarray(m_arr, 'L'))

    target_h = int(round((y1 - y0) * (target_w / float(x1 - x0))))
    out = crop.resize((target_w, target_h), Image.Resampling.LANCZOS)
    return out


def build_workshop_table_sprites(st01_rgb: Image.Image) -> list[dict]:
    """3. 生成 workshop_table/{table_counter,prop_fractionator,prop_furnace,prop_anvil}.png."""
    table_dir = os.path.join(PROD_DIR, 'workshop_table')
    os.makedirs(table_dir, exist_ok=True)
    results = []

    # (a) table_counter.png — 车尾木板台面 (裁自 st01 x=0..756, y=940..1250 -> 368x151)
    tc_crop = st01_rgb.crop((0, 940, 756, 1250)).convert('RGBA')
    tw, th = 368, 151
    tc_small = tc_crop.resize((tw, th), Image.Resampling.LANCZOS)
    tc_arr = np.asarray(tc_small, dtype=np.float32)
    xs = np.arange(tw, dtype=np.float32)[None, :]
    ys = np.arange(th, dtype=np.float32)[:, None]
    a_x = _smoothstep(0.0, 22.0, xs) * (1.0 - _smoothstep(tw - 22.0, float(tw), xs))
    a_y = _smoothstep(0.0, 32.0, ys) * (1.0 - _smoothstep(th - 28.0, float(th), ys))
    tc_alpha = np.clip(a_x * a_y, 0.0, 1.0)
    tc_alpha[:2, :] = 0.0
    tc_alpha[:, :2] = 0.0
    tc_arr[..., 3] = tc_alpha * 255.0
    tc_img = Image.fromarray(np.clip(tc_arr, 0, 255).astype(np.uint8), 'RGBA')
    tc_path = os.path.join(table_dir, 'table_counter.png')
    tc_bytes, tc_size = _save_rgba_under_limit(tc_img, tc_path)
    results.append({'rel': 'assets/pixel-production/workshop_table/table_counter.png', 'size': tc_size, 'bytes': tc_bytes})

    # (b) prop_fractionator.png — 左黑箱分馏箱 (含左摇柄 / 漏斗 / 黄金管 / 前盒)
    frac_bbox = (10, 666, 342, 1114)
    frac_poly = [
        (92, 686), (104, 673), (238, 673), (252, 686), (232, 725),
        (279, 745), (279, 884), (272, 926), (332, 976), (332, 1060),
        (268, 1102), (206, 1074), (150, 1096), (40, 1022), (40, 976),
        (16, 956), (16, 938), (58, 916), (40, 845), (42, 745), (112, 724),
    ]
    frac_img = _polygon_cutout(st01_rgb, frac_bbox, frac_poly, target_w=156, feather_radius=2.2)
    frac_path = os.path.join(table_dir, 'prop_fractionator.png')
    frac_bytes, frac_size = _save_rgba_under_limit(frac_img, frac_path)
    results.append({'rel': 'assets/pixel-production/workshop_table/prop_fractionator.png', 'size': frac_size, 'bytes': frac_bytes})

    # (c) prop_furnace.png — 中闭合盖坩埚蒸馏器 + 密封底座 + 折叠风箱（收紧管口与炉盖凹槽）
    furn_bbox = (288, 636, 566, 1026)
    furn_poly = [
        (332, 694), (386, 672), (446, 695), (470, 704), (528, 643),
        (548, 650), (538, 682), (490, 742), (554, 748), (558, 796),
        (546, 868), (476, 866), (534, 914), (534, 964), (374, 1018),
        (296, 970), (296, 902), (316, 866), (340, 816), (316, 744),
    ]
    furn_img = _polygon_cutout(st01_rgb, furn_bbox, furn_poly, target_w=168, feather_radius=2.2)
    furn_path = os.path.join(table_dir, 'prop_furnace.png')
    furn_bytes, furn_size = _save_rgba_under_limit(furn_img, furn_path)
    results.append({'rel': 'assets/pixel-production/workshop_table/prop_furnace.png', 'size': furn_size, 'bytes': furn_bytes})

    # (d) prop_anvil.png — 右台面角砧 + Ø8 销 + 锻锤 + 淬火碗（收紧 Ø8 销与砧角凹槽，零草地残留）
    anv_bbox = (536, 666, 756, 1018)
    anv_poly = [
        (634, 673), (650, 673), (652, 706), (666, 714), (666, 742),
        (718, 742), (718, 764), (694, 804), (696, 902), (748, 912),
        (750, 956), (712, 978), (732, 992), (726, 1012), (562, 1004),
        (544, 974), (568, 952), (610, 956), (596, 922), (564, 916),
        (566, 836), (586, 818), (578, 782), (548, 762), (554, 746),
        (616, 742), (618, 712), (630, 706),
    ]
    anv_img = _polygon_cutout(st01_rgb, anv_bbox, anv_poly, target_w=160, feather_radius=2.0)
    anv_path = os.path.join(table_dir, 'prop_anvil.png')
    anv_bytes, anv_size = _save_rgba_under_limit(anv_img, anv_path)
    results.append({'rel': 'assets/pixel-production/workshop_table/prop_anvil.png', 'size': anv_size, 'bytes': anv_bytes})

    return results


def _compose_in_3x4_indigo(
    plate: Image.Image,
    target_w: int = 540,
    target_h: int = 720,
    y_center_frac: float = 0.48,
    base_color: tuple[int, int, int] = (15, 20, 31),
    feather_h: int = 36,
    feather_w: int = 0,
    top_vignette: tuple[float, float] = (0.28, 0.55),
    bot_vignette: tuple[float, float] = (0.68, 0.72),
) -> Image.Image:
    """将横向或窄长裁片无拉伸嵌进 540x720 冷靛背景画布并柔边过渡。"""
    fit_w = target_w
    fit_h = int(round(plate.height * (fit_w / float(plate.width))))
    if fit_h > target_h:
        fit_h = target_h
        fit_w = int(round(plate.width * (fit_h / float(plate.height))))

    scaled = plate.resize((fit_w, fit_h), Image.Resampling.LANCZOS).convert('RGBA')
    arr = np.asarray(scaled, dtype=np.float32)
    ah, aw, _ = arr.shape
    alpha = np.ones((ah, aw), dtype=np.float32)

    if feather_h > 0:
        ys = np.arange(ah, dtype=np.float32)[:, None]
        alpha *= _smoothstep(0.0, float(feather_h), ys) * (1.0 - _smoothstep(ah - feather_h, float(ah), ys))
    if feather_w > 0:
        xs = np.arange(aw, dtype=np.float32)[None, :]
        alpha *= _smoothstep(0.0, float(feather_w), xs) * (1.0 - _smoothstep(aw - feather_w, float(aw), xs))

    arr[..., 3] = np.clip(alpha, 0.0, 1.0) * 255.0
    layer = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')

    canvas = Image.new('RGBA', (target_w, target_h), (*base_color, 255))
    px = (target_w - fit_w) // 2
    py = int(round(target_h * y_center_frac - fit_h * 0.5))
    py = max(0, min(target_h - fit_h, py))
    canvas.alpha_composite(layer, (px, py))

    return _apply_vertical_indigo_vignette(
        canvas.convert('RGB'),
        top_end_frac=top_vignette[0],
        top_strength=top_vignette[1],
        bot_start_frac=bot_vignette[0],
        bot_strength=bot_vignette[1],
    )


def build_room_plates() -> list[dict]:
    """4. 五大房间背景图 rooms/{foundry,relic,archive,observatory,training}.png (540x720 RGB PNG)."""
    rooms_dir = os.path.join(PROD_DIR, 'rooms')
    os.makedirs(rooms_dir, exist_ok=True)
    results = []

    # (a) foundry.png <- p02_selection1_case.jpg (768x1376) -> 3:4 截取 (0, 130, 768, 1154)
    p02 = Image.open(os.path.join(PLATES_DIR, 'p02_selection1_case.jpg')).convert('RGB')
    foundry_crop = p02.crop((0, 130, 768, 1154)).resize((540, 720), Image.Resampling.LANCZOS)
    foundry_img = _apply_vertical_indigo_vignette(foundry_crop, 0.24, 0.45, 0.72, 0.65)
    foundry_path = os.path.join(rooms_dir, 'foundry.png')
    foundry_img.save(foundry_path, format='PNG', optimize=True)
    results.append({'rel': 'assets/pixel-production/rooms/foundry.png', 'size': foundry_img.size, 'mode': foundry_img.mode, 'bytes': os.path.getsize(foundry_path)})

    # (b) relic.png <- v3_09 第4列「4. RETROFITTED (EXPEDITION AIRLOCK)」(1344x756)
    #     栏内艺术区 x=1008..1310 (w=302), y=144..714；按 3:4 裁 y=310..713 (302x403) 零标题零边框
    v309 = Image.open(os.path.join(PLATES_DIR, 'v3_09_crystal_era_sanctum_gate_4states.jpg')).convert('RGB')
    relic_crop = v309.crop((1008, 310, 1310, 713)).resize((540, 720), Image.Resampling.LANCZOS)
    relic_img = _apply_vertical_indigo_vignette(relic_crop, 0.26, 0.56, 0.72, 0.64)
    relic_path = os.path.join(rooms_dir, 'relic.png')
    relic_img.save(relic_path, format='PNG', optimize=True)
    results.append({'rel': 'assets/pixel-production/rooms/relic.png', 'size': relic_img.size, 'mode': relic_img.mode, 'bytes': os.path.getsize(relic_path)})

    # (c) archive.png <- v3_05 底部 3x3 页岩主板与药剂瓶 (1344x756)
    #     避开 y=370..398 的 "FAC_ALCHEMY_TABLE..." 标题与引线，裁 (300, 418, 1044, 744)
    v305 = Image.open(os.path.join(PLATES_DIR, 'v3_05_runes_tiers_and_alchemy_board.jpg')).convert('RGB')
    arch_crop = v305.crop((300, 418, 1044, 744))
    archive_img = _compose_in_3x4_indigo(
        arch_crop,
        target_w=540, target_h=720, y_center_frac=0.52,
        base_color=(16, 22, 31), feather_h=44, feather_w=0,
        top_vignette=(0.30, 0.55), bot_vignette=(0.70, 0.72),
    )
    archive_path = os.path.join(rooms_dir, 'archive.png')
    archive_img.save(archive_path, format='PNG', optimize=True)
    results.append({'rel': 'assets/pixel-production/rooms/archive.png', 'size': archive_img.size, 'mode': archive_img.mode, 'bytes': os.path.getsize(archive_path)})

    # (d) observatory.png <- v3_07 第4列「4. RETROFITTED」(1344x756)
    #     栏内艺术区 x=1004..1312, y=122..680 (308x558, 避开上下蓝图字)，左右柔羽扩展成 540x720 完整保留 16m 塔全貌
    v307 = Image.open(os.path.join(PLATES_DIR, 'v3_07_crystal_era_tower_4states.jpg')).convert('RGB')
    obs_crop = v307.crop((1004, 122, 1312, 680))
    obs_img = _compose_in_3x4_indigo(
        obs_crop,
        target_w=540, target_h=720, y_center_frac=0.50,
        base_color=(22, 32, 44), feather_h=28, feather_w=34,
        top_vignette=(0.26, 0.54), bot_vignette=(0.72, 0.68),
    )
    obs_path = os.path.join(rooms_dir, 'observatory.png')
    obs_img.save(obs_path, format='PNG', optimize=True)
    results.append({'rel': 'assets/pixel-production/rooms/observatory.png', 'size': obs_img.size, 'mode': obs_img.mode, 'bytes': os.path.getsize(obs_path)})

    # (e) training.png <- st03_settlement_architecture_benchmark.jpg (1344x756)
    #     取 (120, 0, 1180, 756) 缩到 540x385，上下大半径柔雾延展并叠冷靛暗角，零拉丝且完整保留工坊+旅人+双叉塔
    st03 = Image.open(os.path.join(PLATES_DIR, 'st03_settlement_architecture_benchmark.jpg')).convert('RGB')
    tr_crop = st03.crop((120, 0, 1180, 756))
    tr_band = tr_crop.resize((540, int(round(tr_crop.height * (540.0 / tr_crop.width)))), Image.Resampling.LANCZOS)
    tr_ext = _extend_vertical_seamlessly(
        tr_band, 720, paste_y=115,
        top_tint_color=(14, 20, 32),
        bot_tint_color=(11, 13, 22),
    )
    tr_img = _apply_vertical_indigo_vignette(tr_ext, 0.24, 0.56, 0.64, 0.80)
    tr_path = os.path.join(rooms_dir, 'training.png')
    tr_img.save(tr_path, format='PNG', optimize=True)
    results.append({'rel': 'assets/pixel-production/rooms/training.png', 'size': tr_img.size, 'mode': tr_img.mode, 'bytes': os.path.getsize(tr_path)})

    return results


def _write_preview_sheet(cutout_path: str, table_results: list[dict], room_results: list[dict]) -> str:
    """将带格背景合成的自检预览写到系统临时目录（绝不污染仓库）。"""
    tmp = tempfile.gettempdir()
    # 1) cutout over dark dungeon tint
    cut = Image.open(cutout_path).convert('RGBA')
    bg = Image.new('RGBA', cut.size, (18, 22, 34, 255))
    bg.alpha_composite(cut)
    p1 = os.path.join(tmp, 'v174_cutout_preview.png')
    bg.convert('RGB').save(p1)

    # 2) 4 table props over checkerboard
    board = Image.new('RGBA', (840, 280), (96, 102, 114, 255))
    for y in range(0, 280, 16):
        for x in range(0, 840, 16):
            if ((x // 16) + (y // 16)) % 2 == 0:
                board.paste((124, 130, 144, 255), (x, y, x + 16, y + 16))
    cx = 16
    for info in table_results:
        im = Image.open(os.path.join(ROOT, info['rel'])).convert('RGBA')
        board.alpha_composite(im, (cx, 24))
        cx += im.width + 16
    p2 = os.path.join(tmp, 'v174_props_preview.png')
    board.convert('RGB').save(p2)

    # 3) 5 room plates contact sheet
    sheet = Image.new('RGB', (540 * 3 + 32, 720 * 2 + 24), (10, 12, 18))
    for idx, info in enumerate(room_results):
        im = Image.open(os.path.join(ROOT, info['rel'])).convert('RGB')
        col = idx % 3
        row = idx // 3
        sheet.paste(im, (col * 556, row * 736))
    p3 = os.path.join(tmp, 'v174_rooms_sheet.png')
    sheet.save(p3)
    return f'{p1} | {p2} | {p3}'


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='生成 Ver 17.4 Concept Bible 实机美术资产')
    parser.add_argument('--preview', action='store_true', help='额外在临时目录输出自检预览图')
    args = parser.parse_args(argv)

    home_info = build_home_workshop()
    hero_info, cutout_info, st01_rgb = build_roundtable_hero_and_cutout()
    table_results = build_workshop_table_sprites(st01_rgb)
    room_results = build_room_plates()

    print('[v174-assets] 1) home    :', home_info)
    print('[v174-assets] 2) hero    :', hero_info)
    print('[v174-assets]    cutout  :', cutout_info)
    for r in table_results:
        print('[v174-assets] 3) table   :', r)
    for r in room_results:
        print('[v174-assets] 4) room    :', r)

    if args.preview:
        previews = _write_preview_sheet(os.path.join(ROOT, cutout_info['rel']), table_results, room_results)
        print('[v174-assets] previews   :', previews)
    return 0


if __name__ == '__main__':
    sys.exit(main())
