#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
scripts/build_workshop_hero_scene.py
================================================================================
炼金工坊三仪殿 · 9:16 定制高清底图合成器（Path A · v2 视觉返修版）

产物：assets/pixel-production/workshop_roundtable_hero_9x16.png
      780 × 1688 (= 390 × 844 设计空间 @2x)，RGBA 且 **minAlpha = 255**（100% 不透明）

v2 返修（主控 2026-12-08 人眼实审 3 点穿帮）：
  1. 顶部穹顶 **删除 5 层镜像平铺**（会形成水平重复雾带 + 重复铁链卡扣）。
     改为：单张 bg_combat_table_v2.png 做冷靛双色调压暗成完整高挑石室，
     与参考图上沿只做 **单次 120px 余弦羽化**；再按原图铁链 X 连续补 2 根暗铁垂链。
     全程不叠加任何灰白光晕（暗部只压不提，绝不发灰发白）。
  2. 中下 cabinet 区 **不再程序化绘制平涂木框 / 硬边黑拱洞 / 垂直拉丝**。
     改为：直接采样原图桌台下沿的真实深胡桃木竖板（native y≈505..572），
     纵向镜像错缝延展，沿微弧顶界 + 54px 余弦过渡向下铺满，
     只做桌沿下挂深投影 / 中央炉火余温 / 左右底暗角收边。
     铭牌、旅商微景、抽屉黄铜拉手、火漆战书全部交给 DOM/SVG（PNG 里不画五金）。
  3. 锚点保持 y0=680（design 340..592 场景带）；DOM 分区：
     铭牌 592..628 / 旅商 634..746 / 抽屉带 750..820 / 柜体底沿 820..844。

参考图坐标换算（native → design）：
    designX = (nativeX - 72) * 0.4377105
    designY = 340 + nativeY * 0.4377105

水印（右下角「豆包 AI 生成」，实测 native x890..1015 / y535..570）在缩放前以
「干净桌沿木纹克隆 + 水平镜像 + 9px 羽化补丁」彻底抹除；补丁覆盖区
CROP 局部 x806..891 ↔ native x878..963，完整包住水印可见部分（890..963）。

用法：
    python scripts/build_workshop_hero_scene.py
    python scripts/build_workshop_hero_scene.py --ref "D:\\\\path\\\\to\\\\ref.jpg"
    （亦可用环境变量 AWH_HERO_REF 覆盖参考图路径）
================================================================================
"""

from __future__ import annotations

import argparse
import math
import os
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps

# ---------------------------------------------------------------------------
# 路径与常量
# ---------------------------------------------------------------------------
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

IN_SHELL_REL = os.path.join('assets', 'ui', 'backgrounds', 'bg_combat_table_v2.png')
OUT_REL = os.path.join('assets', 'pixel-production', 'workshop_roundtable_hero_9x16.png')

# 主控参考图（16:9 暗黑哥特炼金像素插画，1024×576）
DEFAULT_REF = os.path.join(
    r'C:\Users\Administrator\.gemini\antigravity\brain',
    '862449b6-9422-488b-ab73-0495f2c58c62',
    '.user_uploaded',
    'media_1796701214251_0969cf9c.jpg',
)

DESIGN_W, DESIGN_H = 390, 844
AT = 2                                             # @2x
HERO_W, HERO_H = DESIGN_W * AT, DESIGN_H * AT      # 780 × 1688

CROP_L, CROP_T, CROP_R, CROP_B = 72, 0, 963, 576   # 891 × 576
S_SCALE = HERO_W / (CROP_R - CROP_L)               # 0.875421
BAND_H = int(round((CROP_B - CROP_T) * S_SCALE))   # 504
BAND_Y = 680                                       # ↔ design y 340

CAB_TOP = 1148                                     # 柜体层起点（hero y）
CAB_ARC = 10                                       # 弧顶振幅（避免直线切缝）
CAB_RAMP = 64                                      # 余弦过渡带宽

# ---- DOM 分区（design px，仅打印用于与 CSS/JS 对齐；PNG 内不画五金） ----
DOM_ZONES = {
    'plate_rail': (592, 628),
    'merchant_niche': (634, 746),
    'drawer_bank': (750, 820),
    'plinth': (820, 844),
}

SEED = 0xA1C4E7


def log(msg: str) -> None:
    print(f'[hero-scene] {msg}')


# ---------------------------------------------------------------------------
# 通用绘图小工具
# ---------------------------------------------------------------------------
def vgrad(size, stops):
    """竖直渐变 RGB 图层。stops = [(pos0..1, (r,g,b)), ...]（须有序，首 0 尾 1）。"""
    w, h = size
    strip = Image.new('RGB', (1, max(2, h)))
    px = strip.load()
    for y in range(strip.height):
        p = y / max(1, strip.height - 1)
        c = stops[0][1]
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= p <= p1:
                k = 0.0 if p1 <= p0 else (p - p0) / (p1 - p0)
                k = 0.5 - 0.5 * math.cos(math.pi * k)          # 余弦插值，天然平滑
                c = tuple(int(round(c0[j] + (c1[j] - c0[j]) * k)) for j in range(3))
                break
        px[0, y] = c
    return strip.resize((w, h), Image.BILINEAR)


def radial_mask(size, center, r0, r1, invert=False):
    """平滑径向 L 遮罩（中心 255 → r1 处 0）。低分辨率逐像素后上采样，天然羽化。"""
    w, h = size
    sw, sh = max(8, w // 8), max(8, h // 8)
    small = Image.new('L', (sw, sh), 0)
    px = small.load()
    cx, cy = center[0] * sw / w, center[1] * sh / h
    sx, sy = r0 * sw / w, r1 * sw / w
    for y in range(sh):
        for x in range(sw):
            d = math.hypot(x - cx, y - cy)
            if d <= sx:
                v = 255
            elif d >= sy:
                v = 0
            else:
                v = int(round(255 * (1 - (d - sx) / max(1e-6, (sy - sx))) ** 1.7))
            px[x, y] = 255 - v if invert else v
    return small.resize((w, h), Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.2))


def add_glow(base, spots, blur=None):
    """spots = [(cx, cy, rx, ry, (r,g,b), strength)] → 加法混合（lighter）叠光。"""
    layer = Image.new('RGB', base.size, (0, 0, 0))
    d = ImageDraw.Draw(layer, 'RGBA')
    for cx, cy, rx, ry, color, strength in spots:
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry],
                  fill=(color[0], color[1], color[2], int(255 * strength)))
    layer = layer.filter(ImageFilter.GaussianBlur(blur or max(10, base.size[0] // 30)))
    return ImageChops.add(base, layer, scale=1.0)


def cosine_mask(size, top=0, bottom=0, left=0, right=0):
    """四边余弦羽化的 L 遮罩（0 边 = 硬边）。余弦曲线保证一阶导连续 → 无可见接缝。"""
    w, h = size
    m = Image.new('L', (w, h), 255)
    px = m.load()
    for y in range(h):
        fy = 1.0
        if top and y < top:
            fy = min(fy, 0.5 - 0.5 * math.cos(math.pi * y / top))
        if bottom and y >= h - bottom:
            fy = min(fy, 0.5 - 0.5 * math.cos(math.pi * (h - 1 - y) / bottom))
        for x in range(w):
            fx = 1.0
            if left and x < left:
                fx = min(fx, 0.5 - 0.5 * math.cos(math.pi * x / left))
            if right and x >= w - right:
                fx = min(fx, 0.5 - 0.5 * math.cos(math.pi * (w - 1 - x) / right))
            px[x, y] = int(round(255 * min(fx, fy)))
    return m


def curved_top_mask(size, y_top, ramp=56, arc=13):
    """顶界为微弧（中间略低）的余弦过渡遮罩 —— 杜绝水平直切线。"""
    w, h = size
    m = Image.new('L', (w, h), 255)
    px = m.load()
    for x in range(w):
        p = x / max(1, w - 1)
        by = y_top + arc * math.sin(math.pi * p)
        for y in range(h):
            a = (y - by) / ramp
            if a <= 0.0:
                v = 0
            elif a >= 1.0:
                v = 255
            else:
                v = int(round(255 * (0.5 - 0.5 * math.cos(math.pi * a))))
            px[x, y] = v
    return m


# ---------------------------------------------------------------------------
# 1. 顶部穹顶：单张石室图 → 冷靛双色调压暗（无灰白雾、无镜像平铺）
# ---------------------------------------------------------------------------
def build_vault(shell):
    k = max(HERO_W / shell.width, HERO_H / shell.height)
    sw, sh = int(round(shell.width * k)), int(round(shell.height * k))
    big = shell.convert('RGB').resize((sw, sh), Image.LANCZOS)
    left = (sw - HERO_W) // 2
    base = big.crop((left, 0, left + HERO_W, HERO_H))

    # 石纹细节先抽出来（后面只吃明度，彻底剔除底图自带的荧光青/蓝）
    gray = base.convert('L')
    # 抬阴影（只抬明度，双色调着色保证抬出来的是暗靛石而不是灰白雾）
    lut = [min(255, int(round(255 * (i / 255) ** 0.50))) for i in range(256)]
    gray = gray.point(lut)
    gray = gray.filter(ImageFilter.UnsharpMask(radius=3, percent=95, threshold=2))

    # 冷靛双色调：最暗 #04060b → 中段 #141a30 → 石面高光 #60709c（永不出灰白）
    base = ImageOps.colorize(gray,
                             black=(4, 6, 11),
                             white=(96, 112, 156),
                             mid=(20, 26, 48))

    # 竖直明度曲线：顶部略压（承托铭牌），中段放到 1.0 保留拱肋层次
    dim = vgrad((HERO_W, HERO_H), [
        (0.00, (186, 186, 194)),
        (0.10, (176, 178, 190)),
        (0.26, (208, 210, 220)),
        (0.44, (238, 238, 246)),
        (0.60, (255, 255, 255)),
        (1.00, (255, 255, 255)),
    ])
    base = ImageChops.multiply(base, dim)

    # 极轻的深靛压角（不是灰雾，只是让两侧石壁更深）
    edge = Image.new('RGB', (HERO_W, HERO_H), (255, 255, 255))
    ed = ImageDraw.Draw(edge)
    for i in range(60):
        kk = (1 - i / 60) ** 1.5
        v = int(255 - 70 * kk)
        ed.line([(i, 0), (i, HERO_H)], fill=(v, v, min(255, v + 12)))
        ed.line([(HERO_W - 1 - i, 0), (HERO_W - 1 - i, HERO_H)],
                fill=(v, v, min(255, v + 12)))
    return ImageChops.multiply(base, edge)


# ---------------------------------------------------------------------------
# 2. 水印抹除 + 场景带（780 × 504）
# ---------------------------------------------------------------------------
def patch_watermark(crop):
    """在 CROP 局部坐标里彻底抹掉右下角「豆包 AI 生成」水印。

    水印 native x890..1015 / y535..570 → CROP 局部 x818..(越界) / y535..570。
    采用更宽的保守覆盖区：
        DST 局部 (806, 498) - (891, 576)    85 × 78
        SRC 局部 (713, 498) - (798, 576)    85 × 78（纯桌沿木纹，无工具/无法阵）
    源块水平镜像后贴入，仅左/上边 9px 羽化（右/下即裁切边界，无需羽化）。
    """
    W, H = crop.size
    dw, dh = W - 806, H - 498
    dst_box = (806, 498, W, H)
    src_box = (798 - dw, 498, 798, 498 + dh)
    src = crop.crop(src_box).transpose(Image.FLIP_LEFT_RIGHT).resize((dw, dh), Image.LANCZOS)
    crop.paste(src, dst_box[:2], cosine_mask((dw, dh), top=10, left=10))
    # 极轻微柔化补丁边界纹理，防止克隆区与周边木纹出现“贴片感”
    region = crop.crop(dst_box).filter(ImageFilter.GaussianBlur(0.4))
    crop.paste(region, dst_box[:2])
    return crop


def build_band(patched):
    band = patched.resize((HERO_W, BAND_H), Image.LANCZOS)              # 780 × 504
    band = ImageEnhance.Color(band).enhance(0.96)
    band = ImageEnhance.Contrast(band).enhance(1.05)
    band = ImageEnhance.Brightness(band).enhance(1.02)
    return band


def paste_band(base, band):
    """单次 120px 余弦羽化把参考图上沿融进石室（不重复平铺、不叠雾）。"""
    base.paste(band, (0, BAND_Y), cosine_mask(band.size, top=124))
    return base


# ---------------------------------------------------------------------------
# 3. 暗铁垂链：按原图铁链 X 从场景带上沿连续补到 y=0
# ---------------------------------------------------------------------------
def draw_chains(base):
    d = ImageDraw.Draw(base, 'RGBA')
    for cx, w in ((152, 9), (622, 8)):
        y = 0
        i = 0
        while y < BAND_Y - 6:
            fade = 1.0 if y < BAND_Y - 200 else max(0.0, (BAND_Y - 6 - y) / 194) ** 1.5
            a = int(196 * fade)
            if a <= 3:
                break
            sway = math.sin(y * 0.017 + cx) * 1.6
            x = cx + sway
            h = 21
            if i % 2 == 0:      # 正环（略宽、有暗心高光）
                d.rectangle([x - w / 2, y, x + w / 2, y + h],
                            fill=(7, 8, 12, a), outline=(40, 46, 60, int(a * 0.9)), width=2)
                d.line([(x - w / 2 + 1.5, y + 3), (x - w / 2 + 1.5, y + h - 3)],
                       fill=(104, 114, 136, int(a * 0.42)))
            else:               # 侧环（窄、几乎全暗）
                d.rectangle([x - w / 2 + 2.2, y, x + w / 2 - 2.2, y + h],
                            fill=(5, 6, 9, a), outline=(30, 34, 45, int(a * 0.8)), width=2)
                d.line([(x + w / 2 - 3.6, y + 4), (x + w / 2 - 3.6, y + h - 4)],
                       fill=(88, 98, 120, int(a * 0.30)))
            y += 15
            i += 1
    return base


# ---------------------------------------------------------------------------
# 4. 柜体：直接采样原图真实胡桃木竖板，镜像错缝延展（零平涂框 / 零黑洞 / 零拉丝）
# ---------------------------------------------------------------------------
def _plank_row(patched, boxes, th):
    """把若干段真实竖板木纹横向拼成一行（段与段之间就是天然木板拼缝），再等比放大到 780 宽。"""
    parts = []
    for (x0, x1, y0, y1, flip) in boxes:
        s = patched.crop((x0, y0, x1, y1))
        parts.append(s.transpose(Image.FLIP_LEFT_RIGHT) if flip else s)
    w = sum(p.width for p in parts)
    row = Image.new('RGB', (w, parts[0].height))
    x = 0
    for p in parts:
        row.paste(p, (x, 0))
        x += p.width
    row = row.resize((HERO_W, th), Image.LANCZOS)
    return ImageEnhance.Contrast(row).enhance(1.05)


def build_cabinet(patched, base):
    W, H = base.size
    ch = H - CAB_TOP

    # 采样源：参考图拱廊内的 **纯竖板区**（已避开拱梁弧线 / 中央浮雕 / 水印）
    #   纯净竖板：native x300..380 与 x600..690 / y520..576
    boxes = [
        (300, 380, 536, 576, False), (600, 690, 536, 576, True),
        (300, 380, 539, 576, True), (600, 690, 539, 576, False),
        (300, 380, 536, 573, True), (600, 690, 536, 573, False),
    ]
    th = 100
    row_a = _plank_row(patched, boxes, th)
    row_b = _plank_row(patched, [(b[0], b[1], b[2] + 3, b[3], not b[4]) for b in boxes], th)

    # 采样区极暗（拱洞阴影），提亮到可读的深胡桃木，再交给纵向明暗曲线压回阴影
    layer = Image.new('RGB', (W, ch), (10, 6, 4))
    rnd = random.Random(SEED ^ 0x5A17)
    y = -th + 20
    i = 0
    fade = 58
    while y < ch:
        t = row_a if i % 2 == 0 else row_b
        t = ImageEnhance.Brightness(t).enhance(0.975 + 0.05 * rnd.random())
        if i == 0:
            layer.paste(t, (0, max(0, y)))
        else:
            layer.paste(t, (0, y), cosine_mask((W, th), top=fade))
        y += th - fade
        i += 1
    layer = ImageEnhance.Brightness(layer).enhance(2.0)
    layer = ImageEnhance.Color(layer).enhance(1.30)
    layer = layer.filter(ImageFilter.GaussianBlur(1.3))
    layer = ImageEnhance.Contrast(layer).enhance(0.96)
    layer = ImageEnhance.Brightness(layer).enhance(0.82)

    # 横向大尺度暖暗起伏（右右暗、中央被炉火余温抬一点），避免整块死平
    hstrip = Image.new('RGB', (W, 1))
    hp = hstrip.load()
    for x in range(W):
        p = x / max(1, W - 1)
        k = 0.80 + 0.20 * math.cos(math.pi * (p - 0.42) * 0.95)
        hp[x, 0] = (int(255 * k), int(255 * (k - 0.02)), int(255 * (k - 0.05)))
    layer = ImageChops.multiply(layer, hstrip.resize((W, ch), Image.BILINEAR))

    # 纵向明暗：上沿挂深投影（桌台压下来）→ 中段微亮（炉火余温）→ 底部沉暗
    shade = vgrad((W, ch), [
        (0.00, (42, 40, 42)),
        (0.16, (112, 110, 112)),
        (0.40, (182, 180, 184)),
        (0.64, (168, 164, 168)),
        (0.88, (112, 108, 112)),
        (1.00, (72, 68, 72)),
    ])
    layer = ImageChops.multiply(layer, shade)

    # 真实木板需要纵向拼缝：极轻的软竖缝（宽 3~5px，alpha 26~46）
    seam = Image.new('RGBA', (W, ch), (0, 0, 0, 0))
    sd = ImageDraw.Draw(seam)
    for x in (146, 383, 612):
        sd.line([(x + rnd.uniform(-6, 6), 0), (x + rnd.uniform(-6, 6), ch)],
                fill=(6, 3, 2, rnd.randint(26, 46)), width=rnd.choice([3, 4, 5]))
    seam = seam.filter(ImageFilter.GaussianBlur(1.5))
    layer = Image.alpha_composite(layer.convert('RGBA'), seam).convert('RGB')

    # 纵向承接：顶界微弧余弦过渡（局部 0 处已 33% → 与场景带叠加；hero 1184 处已 100% 全不透明）
    mask = curved_top_mask((W, ch), y_top=-22, ramp=CAB_RAMP, arc=CAB_ARC)
    base.paste(layer, (0, CAB_TOP), mask)

    # 桌沿下挂深投影（真实物理阴影，不是框线）
    sh = Image.new('L', (W, 150), 0)
    sp = sh.load()
    for yy in range(150):
        a = 150 if yy < 30 else int(round(150 * (1 - (yy - 30) / 120) ** 1.6))
        for xx in range(W):
            sp[xx, yy] = a
    base.paste(Image.new('RGB', (W, 150), (0, 0, 0)), (0, CAB_TOP - 20), sh)

    # 柜体明暗：中央炉火余温 + 左右/底部收边
    base = add_glow(base, [
        (392, CAB_TOP + 120, 300, 150, (255, 138, 48), 0.085),
    ], blur=90)

    edge = Image.new('RGB', (W, ch), (255, 255, 255))
    ed = ImageDraw.Draw(edge)
    for i in range(96):
        kk = (1 - i / 96) ** 1.6
        v = int(255 - 96 * kk)
        ed.line([(i, 0), (i, ch)], fill=(v, int(v * 0.92), int(v * 0.88)))
        ed.line([(W - 1 - i, 0), (W - 1 - i, ch)], fill=(v, int(v * 0.92), int(v * 0.88)))
    for j in range(80):
        kk = (1 - j / 80) ** 1.5
        v = int(255 - 118 * kk)
        ed.line([(0, ch - 1 - j), (W, ch - 1 - j)], fill=(v, int(v * 0.9), int(v * 0.86)))
    cab = base.crop((0, CAB_TOP, W, H))
    base.paste(ImageChops.multiply(cab, edge), (0, CAB_TOP))
    return base


# ---------------------------------------------------------------------------
# 5. 全局光影整合：暖光池 / 冷角 / 暗角 / 颗粒
# ---------------------------------------------------------------------------
def grade_scene(base):
    W, H = base.size

    # 炉火 → 桌面 暖光（唯一暖源，只在器物附近，不冲穹顶）
    base = add_glow(base, [
        (392, 972, 230, 140, (255, 132, 40), 0.30),    # 炉膛炽光（design 196,486）
        (392, 1092, 440, 104, (255, 146, 52), 0.22),   # 桌面暖光池（design 196,546）
    ])
    # 翡翠药液 / 黄铜反射的极小面积冷亮
    base = add_glow(base, [
        (126, 986, 38, 38, (58, 226, 138), 0.36),      # 分馏瓶药液（design 63,493）
        (700, 978, 34, 34, (255, 190, 96), 0.26),      # 右提灯（design 350,489）
        (620, 924, 22, 22, (255, 176, 88), 0.20),      # 壁龛烛（design 310,462）
    ])

    # 左右边缘冷压（紫调收边，仍属深暗不是灰雾）
    edges = Image.new('RGB', (W, H), (255, 255, 255))
    ed = ImageDraw.Draw(edges)
    for i in range(74):
        k = (1 - i / 74) ** 1.45
        v = int(255 - (255 - 26) * k)
        ed.line([(i, 0), (i, H)], fill=(v, v, min(255, v + 6)))
        ed.line([(W - 1 - i, 0), (W - 1 - i, H)], fill=(v, v, min(255, v + 6)))
    base = ImageChops.multiply(base, edges)

    # 暗角（椭圆，中心略上，底部自然更沉）
    vig = radial_mask((W, H), (W * 0.5, H * 0.56), 380, 1090, invert=True)
    vig = Image.eval(vig, lambda v: 255 - int(v * 0.40))
    vg = Image.new('RGB', (W, H))
    vp, vmp = vg.load(), vig.load()
    for y in range(H):
        for x in range(W):
            v = vmp[x, y]
            vp[x, y] = (max(0, v - 3), max(0, v - 1), min(255, v + 4))
    base = ImageChops.multiply(base, vg)

    # 细颗粒（统一色温、吃掉任何残留拼接边界）
    noise = Image.effect_noise((W, H), 14).convert('L')
    noise_rgb = Image.merge('RGB', (noise, noise, noise))
    base = Image.blend(base, ImageChops.add(base, Image.eval(noise_rgb, lambda v: int(v * 0.09))), 0.5)
    return base


# ---------------------------------------------------------------------------
# 6. 产物断言 / 接缝体检
# ---------------------------------------------------------------------------
def band_stats(img):
    g = img.convert('L')
    out = []
    for name, y0, y1 in (('vault', 0, BAND_Y),
                         ('band', BAND_Y, BAND_Y + BAND_H),
                         ('cabinet', BAND_Y + BAND_H, HERO_H)):
        crop = g.crop((0, y0, g.width, y1))
        hist = crop.histogram()
        total = sum(hist) or 1
        out.append((name, sum(i * n for i, n in enumerate(hist)) / total))
    return out


def seam_report(img):
    """相邻行平均亮度最大跳变（越小 = 越不可能出现可见横切线）。"""
    g = img.convert('L').resize((HERO_W // 4, HERO_H // 4), Image.BILINEAR)
    w, h = g.size
    px = g.load()
    rows = []
    for y in range(h):
        s = 0
        for x in range(w):
            s += px[x, y]
        rows.append(s / w)
    best = (0.0, 0)
    for y in range(1, h):
        d = abs(rows[y] - rows[y - 1])
        if d > best[0]:
            best = (d, y * 4)
    return best


def assert_output(img, out_path):
    ok = True
    rgba = img.convert('RGBA')
    if rgba.size != (HERO_W, HERO_H):
        log(f'FAIL size = {rgba.size} (expect {(HERO_W, HERO_H)})')
        ok = False
    ext = rgba.getextrema()[3]
    if ext != (255, 255):
        log(f'FAIL alpha extrema = {ext} (expect (255, 255))')
        ok = False
    for (x, y) in ((0, 0), (HERO_W - 1, 0), (0, HERO_H - 1), (HERO_W - 1, HERO_H - 1),
                   (HERO_W // 2, HERO_H // 2)):
        a = rgba.getpixel((x, y))[3]
        if a != 255:
            log(f'FAIL alpha at {(x, y)} = {a}')
            ok = False
    size = os.path.getsize(out_path)
    log(f'size = {rgba.size[0]}x{rgba.size[1]}  minAlpha = {ext[0]}  '
        f'bytes = {size} ({size / 1024:.1f} KB)')
    for name, mean in band_stats(rgba):
        log(f'band mean luma {name:8s} = {mean:5.1f}')
        if mean < 10:
            log(f'WARN {name} 带平均亮度过低（{mean:.1f}），可能死黑')
    d, y = seam_report(rgba)
    log(f'seam check: max adjacent-row delta = {d:.2f} @ y≈{y}')
    if d > 6.0:
        log(f'WARN 行亮度跳变偏大（{d:.2f} @ y≈{y}），可能存在可见横切线')
    if not (700_000 <= size <= 1_900_000):
        log(f'WARN 体积 {size}B 超出蓝图预算 0.7–1.9MB（不阻断构建）')
    return ok


def main(argv=None):
    ap = argparse.ArgumentParser(description='Build workshop round-table hero 9:16 scene')
    ap.add_argument('--ref', default=os.environ.get('AWH_HERO_REF', DEFAULT_REF),
                    help='16:9 参考图路径（1024×576）')
    ap.add_argument('--out', default=OUT_REL)
    args = ap.parse_args(argv)

    shell_path = os.path.join(ROOT, IN_SHELL_REL)
    out_path = args.out if os.path.isabs(args.out) else os.path.join(ROOT, args.out)

    for p in (shell_path, args.ref):
        if not os.path.exists(p):
            log(f'ERROR 缺少输入素材：{p}')
            return 1

    shell = Image.open(shell_path)
    log(f'IN_SHELL = {shell_path}  ({shell.width}x{shell.height} {shell.mode})')

    ref = Image.open(args.ref)
    log(f'IN_REF   = {args.ref}  ({ref.width}x{ref.height})')
    if ref.size != (1024, 576):
        log(f'WARN 参考图非 1024×576（实测 {ref.size}），先归一到 1024×576 再按固定裁切取景')
        ref = ref.convert('RGB').resize((1024, 576), Image.LANCZOS)
    ref = ref.convert('RGB')

    log('1/6 穹顶：单张石室 → 冷靛双色调（无镜像平铺 / 无灰白雾）…')
    base = build_vault(shell)

    log('2/6 场景带：水印克隆抹除 → 780×504 → 单次 124px 余弦羽化…')
    crop = ref.crop((CROP_L, CROP_T, CROP_R, CROP_B))                  # 891 × 576
    crop = patch_watermark(crop)
    band = build_band(crop)
    base = paste_band(base, band)

    log('3/6 暗铁垂链：按原图铁链 X 连续补到 y=0…')
    base = draw_chains(base)

    log('4/6 柜体：采样真实胡桃木竖板 → 镜像错缝 + 微弧顶界余弦过渡…')
    base = build_cabinet(crop, base)

    log('5/6 全局光影整合（暖光池 / 冷角 / 暗角 / 颗粒）…')
    base = grade_scene(base)

    log('6/6 产物断言…')
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out = base.convert('RGBA')
    out.save(out_path, 'PNG', optimize=True)

    good = assert_output(out, out_path)
    if not good:
        log('BUILD FAILED')
        return 1

    print()
    log('--- PNG 分区（hero px ↔ design px = hero / 2）---')
    anchors = {
        'vault': (0, BAND_Y),
        'scene_band': (BAND_Y, BAND_Y + BAND_H),
        'cabinet_join': (CAB_TOP, BAND_Y + BAND_H),
    }
    for k, v in anchors.items():
        print(f'    {k:16s} hero {v}  design {(round(v[0] / AT, 1), round(v[1] / AT, 1))}')
    print()
    log('--- DOM 分区（design px，CSS/JS 对齐用；PNG 内不画五金）---')
    for k, v in DOM_ZONES.items():
        print(f'    {k:16s} design {v}')
    for name, ny in (('fractionator', 123), ('furnace', 173), ('anvil', 269)):
        print(f'    prop {name:15s} design y {round(340 + ny * 0.4377105, 1)} '
              f'.. {round(340 + (ny + 240) * 0.4377105, 1)}')
    print()
    log(f'OK -> {out_path}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
