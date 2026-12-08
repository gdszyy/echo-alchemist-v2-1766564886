#!/usr/bin/env python3
"""
scripts/render_workshop_table_sprites.py — Ver 16.3 高精细 16-bit 像素炼金长桌与桌面物件渲染器

生成 5 张带真透明背景 (RGBA alpha=0)、1px 暗黑描边、方向光照、4x4 Bayer 抖动、
木纹/石砌/锻铁质感与近邻 2x 锐利放大的像素风透明精灵图：
  1. table_counter.png      (368x156) — 3/4 视角弧形暗黑胡桃木炼金长桌
  2. prop_fractionator.png  (144x152) — 炼金分馏仪（混汞摇球晶盅 + 12 槽黄铜分馏轮 + 收集槽）
  3. prop_furnace.png       (176x164) — 炼金倍率熔炉（铆接石铁拱炉 + 炽焰坩埚 + Plinko 倍率钉格）
  4. prop_anvil.png         (160x132) — 符文锻铁台（重铁砧 + 炽热符文胚 + 6 格炉火热 pips + 迷你煤炉/锤钳）
  5. prop_merchant.png      (152x116) — 神秘炼金商（紫金水晶提灯 + 满溢珍奇弹珠的天鹅绒行囊 + 卷轴天平）
"""
import math
import pathlib
import numpy as np
from PIL import Image

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = REPO_ROOT / "assets" / "pixel-production" / "workshop_table"
PREVIEW_PATH = pathlib.Path(
    r"C:\Users\Administrator\.gemini\antigravity\brain\862449b6-9422-488b-ab73-0495f2c58c62\scratch\workshop_table_preview.png"
)

BAYER4 = np.array([
    [ 0,  8,  2, 10],
    [12,  4, 14,  6],
    [ 3, 11,  1,  9],
    [15,  7, 13,  5],
], dtype=np.float32) / 16.0 - 0.5


def hex_rgba(h: str, a: int = 255) -> tuple[int, int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


OUTLINE = hex_rgba("#0c0910")


class PixelCanvas:
    def __init__(self, w: int, h: int):
        self.w = w
        self.h = h
        self.buf = np.zeros((h, w, 4), dtype=np.uint8)

    def put(self, x: int, y: int, c: tuple[int, int, int, int]):
        if 0 <= x < self.w and 0 <= y < self.h:
            if c[3] >= 250:
                self.buf[y, x] = c
            elif c[3] > 0:
                a = c[3] / 255.0
                dst = self.buf[y, x].astype(np.float32)
                src = np.array(c[:3], dtype=np.float32)
                da = dst[3] / 255.0
                oa = a + da * (1.0 - a)
                if oa > 1e-4:
                    rgb = (src * a + dst[:3] * da * (1.0 - a)) / oa
                    self.buf[y, x, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
                    self.buf[y, x, 3] = int(round(oa * 255))

    def rect(self, x0: int, y0: int, w: int, h: int, c: tuple[int, int, int, int]):
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                self.put(x, y, c)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, fn):
        x0 = max(0, int(math.floor(cx - rx - 1)))
        x1 = min(self.w - 1, int(math.ceil(cx + rx + 1)))
        y0 = max(0, int(math.floor(cy - ry - 1)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry + 1)))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                nx = (x - cx) / max(0.5, rx)
                ny = (y - cy) / max(0.5, ry)
                d = nx * nx + ny * ny
                if d <= 1.0:
                    c = fn(x, y, nx, ny, d)
                    if c is not None:
                        self.put(x, y, c)

    def line(self, x0: int, y0: int, x1: int, y1: int, c: tuple[int, int, int, int]):
        steps = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(steps + 1):
            x = int(round(x0 + (x1 - x0) * i / steps))
            y = int(round(y0 + (y1 - y0) * i / steps))
            self.put(x, y, c)

    def add_outline(self, color=OUTLINE):
        alpha = self.buf[:, :, 3] > 0
        padded = np.pad(alpha, 1, mode="constant", constant_values=False)
        neigh = (
            padded[:-2, 1:-1] | padded[2:, 1:-1] |
            padded[1:-1, :-2] | padded[1:-1, 2:]
        )
        edge = (~alpha) & neigh
        self.buf[edge] = color

    def to_image_2x(self) -> Image.Image:
        img = Image.fromarray(self.buf, "RGBA")
        return img.resize((self.w * 2, self.h * 2), Image.Resampling.NEAREST)


def dither_pick(palette: list[tuple[int, int, int, int]], t: float, x: int, y: int) -> tuple[int, int, int, int]:
    t = max(0.0, min(0.999, t + BAYER4[y & 3, x & 3] * 0.22))
    idx = min(len(palette) - 1, int(t * len(palette)))
    return palette[idx]


def render_table_counter() -> Image.Image:
    W, H = 184, 78
    cv = PixelCanvas(W, H)
    cx = (W - 1) * 0.5
    wood = [
        hex_rgba("#160e0b"),
        hex_rgba("#241711"),
        hex_rgba("#382319"),
        hex_rgba("#4e3122"),
        hex_rgba("#69442e"),
        hex_rgba("#87593a"),
    ]
    apron = [hex_rgba("#0d0807"), hex_rgba("#18100d"), hex_rgba("#231712"), hex_rgba("#312018")]
    brass = [hex_rgba("#523a18"), hex_rgba("#856026"), hex_rgba("#b88839"), hex_rgba("#ecc168")]

    # 3/4 视角弧形前倾桌面：外弧包裹，内凹面朝向玩家
    for y in range(6, H - 3):
        for x in range(2, W - 2):
            nx = (x - cx) / 86.0
            if abs(nx) > 1.0:
                continue
            curve = (nx * nx)
            top_y = 14.0 - curve * 7.5
            front_lip_y = 43.0 - curve * 15.0
            bevel_y = front_lip_y + 4.5
            apron_bot = bevel_y + 18.0 + curve * 3.0

            if y < top_y or y > apron_bot:
                continue

            # 弧形桌面顶面（含木纹、暖金炉火中央反光、嵌铜弧边）
            if y < front_lip_y:
                depth = (y - top_y) / max(1.0, front_lip_y - top_y)
                # 放射状木板缝 + 顺弧木纹
                plank_ang = math.atan2(y + 40.0, x - cx)
                grain = math.sin(depth * 24.0 + math.sin(nx * 9.0) * 1.6) * 0.14
                seam = 1 if abs((plank_ang * 14.0) % 1.0 - 0.5) > 0.47 else 0
                hearth_glow = math.exp(-((nx * 2.2) ** 2 + ((depth - 0.28) * 2.4) ** 2))
                light = 0.34 + (1.0 - depth) * 0.22 + hearth_glow * 0.36 + grain - seam * 0.22
                c = dither_pick(wood, light, x, y)
                # 外圈嵌黄铜细线
                if 0.08 < depth < 0.14 or 0.88 < depth < 0.94:
                    c = dither_pick(brass, 0.45 + hearth_glow * 0.4, x, y)
                # 桌面中心微弱灼烧炼金阵刻纹
                r_c = math.hypot(nx * 2.5, (depth - 0.48) * 1.4)
                if 0.36 < r_c < 0.42:
                    c = dither_pick(brass, 0.3 + hearth_glow * 0.55, x, y)
                cv.put(x, y, c)
            elif y < bevel_y:
                # 厚木桌前缘倒角亮边
                bt = (y - front_lip_y) / max(1.0, bevel_y - front_lip_y)
                glow = math.exp(-(nx * 2.0) ** 2) * 0.25
                c = dither_pick(wood, 0.85 - bt * 0.35 + glow, x, y)
                if bt < 0.28:
                    c = dither_pick(brass, 0.72 + glow * 0.2, x, y)
                cv.put(x, y, c)
            else:
                # 桌下竖板暗影护裙
                at = (y - bevel_y) / max(1.0, apron_bot - bevel_y)
                rib = 0.25 if ((x + int(nx * 4)) % 11 == 0) else 0.0
                c = dither_pick(apron, 0.58 - at * 0.42 - rib, x, y)
                cv.put(x, y, c)

    cv.add_outline()
    return cv.to_image_2x()


def render_prop_fractionator() -> Image.Image:
    W, H = 72, 76
    cv = PixelCanvas(W, H)
    cx = 36
    brass = [hex_rgba("#4c3416"), hex_rgba("#7d5822"), hex_rgba("#b88839"), hex_rgba("#f0c66c"), hex_rgba("#fef3c7")]
    iron = [hex_rgba("#181c28"), hex_rgba("#293142"), hex_rgba("#424d66"), hex_rgba("#64748b")]
    glass = [hex_rgba("#102433"), hex_rgba("#1d445c"), hex_rgba("#387c9e"), hex_rgba("#7dd3fc"), hex_rgba("#e0f2fe")]

    # 1. 支撑黄铜三脚底座
    for lx in (-16, 0, 16):
        cv.line(cx + lx // 2, 54, cx + lx, 68, brass[1])
        cv.line(cx + lx // 2 + 1, 54, cx + lx + 1, 68, brass[2])
        cv.rect(cx + lx - 2, 67, 5, 3, brass[3])

    # 2. 底部斜出珠收集滑槽
    for i in range(18):
        sx = cx - 4 + i
        sy = 60 + i // 4
        cv.rect(sx, sy, 2, 4, brass[1])
        cv.put(sx, sy, brass[3])

    # 3. 中段：12 槽黄铜分馏轮（直接对应第二层分馏轮盘机制）
    wheel_y = 44
    cv.ellipse(cx, wheel_y, 17, 17, lambda x, y, nx, ny, d: (
        dither_pick(brass, 0.72 - nx * 0.25 - ny * 0.25, x, y) if d > 0.66
        else (dither_pick(iron, 0.45 - ny * 0.2, x, y) if d > 0.28 else dither_pick(brass, 0.6, x, y))
    ))
    # 12 个交替开放金槽 / 暗铁锁格
    for s in range(12):
        ang = s * (math.pi * 2 / 12.0) - math.pi / 2
        sx = int(round(cx + math.cos(ang) * 11.5))
        sy = int(round(wheel_y + math.sin(ang) * 11.5))
        is_open = (s % 2 == 0)
        slot_c = hex_rgba("#fde047") if is_open else hex_rgba("#334155")
        cv.rect(sx - 1, sy - 1, 3, 3, OUTLINE)
        cv.put(sx, sy, slot_c)
        if is_open:
            cv.put(sx, sy - 1, hex_rgba("#4ade80"))
    # 轮心嵌宝石铆钉
    cv.rect(cx - 2, wheel_y - 2, 5, 5, brass[3])
    cv.put(cx, wheel_y, hex_rgba("#38bdf8"))

    # 4. 黄铜颈阀
    cv.rect(cx - 5, 25, 11, 5, brass[2])
    cv.rect(cx - 3, 26, 7, 3, brass[3])
    cv.rect(cx - 7, 27, 3, 2, hex_rgba("#22c55e"))  # 绿金总闸把手

    # 5. 顶层：水晶混汞摇球晶盅（内含多色发光弹珠）
    globe_y = 15
    cv.ellipse(cx, globe_y, 13, 12, lambda x, y, nx, ny, d: (
        dither_pick(glass, 0.42 - nx * 0.32 - ny * 0.32 + (0.28 if d > 0.72 else 0.0), x, y)
    ))
    marbles = [
        (-5, 2, hex_rgba("#ef4444"), hex_rgba("#fecaca")),
        (0, 4, hex_rgba("#3b82f6"), hex_rgba("#bfdbfe")),
        (5, 1, hex_rgba("#f59e0b"), hex_rgba("#fef08a")),
        (-2, -3, hex_rgba("#10b981"), hex_rgba("#a7f3d0")),
        (3, -4, hex_rgba("#a855f7"), hex_rgba("#e9d5ff")),
    ]
    for mx, my, mc, mh in marbles:
        cv.ellipse(cx + mx, globe_y + my, 2.3, 2.3, lambda x, y, nx, ny, d, _c=mc, _h=mh: _h if (nx < -0.15 and ny < -0.15) else _c)
    # 玻璃弧形高光 + 黄铜顶冠
    cv.line(cx - 8, globe_y - 6, cx - 5, globe_y - 8, glass[4])
    cv.rect(cx - 6, 2, 13, 3, brass[2])
    cv.rect(cx - 2, 0, 5, 3, brass[3])

    cv.add_outline()
    return cv.to_image_2x()


def render_prop_furnace() -> Image.Image:
    W, H = 88, 82
    cv = PixelCanvas(W, H)
    cx = 44
    stone = [hex_rgba("#18151d"), hex_rgba("#27222e"), hex_rgba("#3b3545"), hex_rgba("#524a5e")]
    iron = [hex_rgba("#11131b"), hex_rgba("#202533"), hex_rgba("#353e52"), hex_rgba("#55627d")]
    fire = [hex_rgba("#9a3412"), hex_rgba("#ea580c"), hex_rgba("#f59e0b"), hex_rgba("#fde047"), hex_rgba("#fffbeb")]
    brass = [hex_rgba("#7c5620"), hex_rgba("#b88839"), hex_rgba("#f59e0b"), hex_rgba("#fde047")]

    # 1. 顶部石铁烟囱（紫金烟雾在前端 Canvas 上动态升腾）
    cv.rect(cx - 8, 5, 17, 13, stone[1])
    cv.rect(cx - 10, 3, 21, 4, iron[2])
    cv.rect(cx - 6, 4, 13, 2, hex_rgba("#581c87"))  # 炉口暗紫微光

    # 2. 穹顶石砖炉身
    dome_cy = 44
    cv.ellipse(cx, dome_cy, 33, 28, lambda x, y, nx, ny, d: (
        None if y > 69 else dither_pick(
            stone,
            0.62 - nx * 0.22 - ny * 0.25 - (0.22 if ((y // 5) * 7 + (x // 8)) % 3 == 0 else 0.0),
            x, y
        )
    ))
    # 锻铁拱箍与铆钉
    for x in range(cx - 32, cx + 33):
        nx = (x - cx) / 33.0
        ry = int(round(46 - (1.0 - nx * nx) * 26))
        if abs(nx) < 0.96:
            cv.put(x, ry, iron[2])
            cv.put(x, ry + 1, iron[1])
            if x % 6 == 0:
                cv.put(x, ry, iron[3])

    # 3. 炉门铁底台座
    cv.rect(cx - 35, 65, 71, 8, iron[1])
    cv.rect(cx - 33, 66, 67, 2, iron[2])

    # 4. 炽焰拱形炉膛 + 金色坩埚 + 内部 Plinko 倍率钉格
    hearth_y = 53
    cv.ellipse(cx, hearth_y, 16, 15, lambda x, y, nx, ny, d: (
        None if y > 66 else (
            dither_pick(iron, 0.55 - nx * 0.2, x, y) if d > 0.72
            else dither_pick(fire, 0.85 - math.hypot(nx, ny + 0.15) * 0.75, x, y)
        )
    ))
    # 炉膛内部微缩 Plinko 金钉点阵
    for row in range(3):
        py = 42 + row * 4
        for col in range(-row, row + 1, 2):
            px = cx + col * 3
            cv.put(px, py, brass[3])
    # 中心发光坩埚
    cv.rect(cx - 6, 55, 13, 7, iron[1])
    cv.rect(cx - 5, 54, 11, 3, fire[3])
    cv.rect(cx - 3, 53, 7, 2, fire[4])
    # 炉唇倍率齿槽 (x3 / x1 / x0)
    for sx in range(cx - 12, cx + 13, 4):
        cv.rect(sx, 63, 2, 3, brass[2] if abs(sx - cx) >= 8 else iron[3])

    # 5. 右侧铰链圆铁炉门（敞开状态）
    cv.ellipse(cx + 23, 52, 7, 10, lambda x, y, nx, ny, d: (
        dither_pick(iron, 0.55 - nx * 0.25 - ny * 0.25, x, y)
    ))
    cv.rect(cx + 21, 50, 4, 4, brass[1])

    cv.add_outline()
    return cv.to_image_2x()


def render_prop_anvil() -> Image.Image:
    W, H = 80, 66
    cv = PixelCanvas(W, H)
    iron = [hex_rgba("#141722"), hex_rgba("#242a3a"), hex_rgba("#3b445c"), hex_rgba("#64748b"), hex_rgba("#94a3b8")]
    rune_glow = [hex_rgba("#9a3412"), hex_rgba("#ea580c"), hex_rgba("#fbbf24"), hex_rgba("#fef08a")]
    fire = [hex_rgba("#b91c1c"), hex_rgba("#f97316"), hex_rgba("#fde047")]
    wood = [hex_rgba("#3f2616"), hex_rgba("#6e4427"), hex_rgba("#965f38")]

    # 1. 右侧紧凑迷你炼金煤炉（拱顶 + 拱形炽焰炉口 + 烟囱）
    fx, fy = 61, 41
    for ry in range(fy - 16, fy - 11):
        inset = (fy - 11 - ry)
        cv.rect(fx - 11 + inset, ry, 22 - inset * 2, 1, iron[2])
    cv.rect(fx - 12, fy - 11, 24, 22, iron[1])
    cv.rect(fx - 13, fy - 11, 26, 2, iron[3])
    cv.rect(fx - 3, fy - 21, 7, 6, iron[1])
    cv.rect(fx - 4, fy - 22, 9, 2, iron[3])
    cv.ellipse(fx, fy + 1, 7, 8, lambda x, y, nx, ny, d: (
        None if y > fy + 8 else (
            iron[2] if d > 0.72 else dither_pick(fire, 0.92 - math.hypot(nx, ny) * 0.75, x, y)
        )
    ))

    # 2. 左侧重型锻铁砧（占主体）
    ax, ay = 28, 36
    # 砧座梯形底座
    for y in range(ay + 6, ay + 18):
        t = (y - (ay + 6)) / 12.0
        hw = int(8 + t * 9)
        for x in range(ax - hw, ax + hw + 1):
            cv.put(x, y, dither_pick(iron, 0.55 - t * 0.3 + ((ax - x) / 25.0), x, y))
    # 砧腰与 6 枚炽热锻打格 pips（映射 6 锤硬上限）
    cv.rect(ax - 7, ay - 2, 15, 9, iron[1])
    for i in range(6):
        px = ax - 5 + i * 2
        cv.put(px, ay + 2, rune_glow[2] if i < 4 else iron[3])
    # 砧顶平面 + 左尖角（anvil horn）
    cv.rect(ax - 13, ay - 8, 29, 7, iron[2])
    cv.rect(ax - 12, ay - 8, 27, 2, iron[4])
    for i in range(11):
        h = max(1, 5 - i // 2)
        cv.rect(ax - 14 - i, ay - 7 + i // 4, 1, h, iron[3] if i < 5 else iron[2])

    # 3. 砧面正在锻打的炽红发光六角符文石坯
    rx, ry = ax + 1, ay - 12
    cv.ellipse(rx, ry, 7, 4, lambda x, y, nx, ny, d: (
        dither_pick(rune_glow, 0.92 - d * 0.55, x, y)
    ))
    cv.put(rx, ry, rune_glow[3])
    cv.put(rx - 2, ry, rune_glow[3])
    cv.put(rx + 2, ry, rune_glow[3])

    # 4. 前方桌面的锻锤与铁钳
    cv.line(18, 57, 36, 53, wood[1])
    cv.line(18, 58, 36, 54, wood[2])
    cv.rect(34, 50, 7, 6, iron[3])
    cv.line(42, 56, 56, 52, iron[2])
    cv.line(42, 58, 56, 54, iron[3])

    cv.add_outline()
    return cv.to_image_2x()


def render_prop_merchant() -> Image.Image:
    W, H = 76, 58
    cv = PixelCanvas(W, H)
    brass = [hex_rgba("#5c3f18"), hex_rgba("#946a28"), hex_rgba("#c8963e"), hex_rgba("#f5cd6e")]
    amethyst = [hex_rgba("#4c1d95"), hex_rgba("#7c3aed"), hex_rgba("#c084fc"), hex_rgba("#f5d0fe")]
    velvet = [hex_rgba("#1e102e"), hex_rgba("#341b52"), hex_rgba("#4f287a"), hex_rgba("#6d3aa6")]
    gold = [hex_rgba("#926218"), hex_rgba("#d4a644"), hex_rgba("#fde047")]

    # 1. 左侧：黑曜黄铜紫晶提灯
    lx, ly = 18, 32
    cv.rect(lx - 6, ly + 11, 13, 4, brass[1])
    cv.rect(lx - 5, ly - 9, 11, 3, brass[2])
    cv.rect(lx - 3, ly - 13, 7, 4, brass[3])
    cv.put(lx, ly - 15, brass[3])
    cv.ellipse(lx, ly + 1, 6, 9, lambda x, y, nx, ny, d: (
        dither_pick(amethyst, 0.95 - math.hypot(nx, ny) * 0.72, x, y)
    ))
    cv.rect(lx - 5, ly - 6, 2, 17, brass[2])
    cv.rect(lx + 4, ly - 6, 2, 17, brass[2])

    # 2. 中央：敞口紫绒行商药囊 + 溢出奇珍弹珠
    bx, by = 41, 38
    cv.ellipse(bx, by, 14, 11, lambda x, y, nx, ny, d: (
        dither_pick(velvet, 0.65 - nx * 0.2 - ny * 0.25, x, y)
    ))
    cv.rect(bx - 12, by - 4, 24, 3, gold[1])  # 金线镶边
    gems = [
        (-5, -7, hex_rgba("#f43f5e"), hex_rgba("#fecdd3")),
        (0, -9, hex_rgba("#38bdf8"), hex_rgba("#e0f2fe")),
        (6, -7, hex_rgba("#fbbf24"), hex_rgba("#fef9c3")),
        (-2, -4, hex_rgba("#34d399"), hex_rgba("#d1fae5")),
        (4, -4, hex_rgba("#c084fc"), hex_rgba("#f3e8ff")),
    ]
    for gx, gy, gc, gh in gems:
        cv.ellipse(bx + gx, by + gy, 2.2, 2.2, lambda x, y, nx, ny, d, _c=gc, _h=gh: _h if (nx < -0.15 and ny < -0.15) else _c)

    # 3. 右侧：金色卷轴与袖珍天平
    sx, sy = 62, 40
    cv.rect(sx - 2, sy - 11, 4, 18, brass[2])
    cv.rect(sx - 8, sy - 10, 16, 2, brass[3])
    cv.rect(sx - 9, sy - 4, 5, 3, gold[2])
    cv.rect(sx + 5, sy - 4, 5, 3, gold[2])
    # 前景金色契约卷轴
    cv.rect(47, 45, 19, 6, hex_rgba("#e7d3a3"))
    cv.rect(46, 44, 3, 8, gold[1])
    cv.rect(64, 44, 3, 8, gold[1])

    cv.add_outline()
    return cv.to_image_2x()


def build_preview(imgs: dict[str, Image.Image]):
    # 模拟 390x400 手机端工作台透明叠合预览图（深色半透明战斗底 + 弧形桌 + 4 物件）
    PW, PH = 380, 340
    bg = Image.new("RGBA", (PW, PH), (14, 18, 28, 255))
    arr = np.array(bg)
    # 淡淡网格模拟模糊战斗背景
    arr[::20, :, :3] = np.clip(arr[::20, :, :3].astype(np.int16) + 10, 0, 255).astype(np.uint8)
    arr[:, ::20, :3] = np.clip(arr[:, ::20, :3].astype(np.int16) + 10, 0, 255).astype(np.uint8)
    bg = Image.fromarray(arr, "RGBA")

    table = imgs["table_counter.png"]
    bg.alpha_composite(table, ((PW - table.width) // 2, PH - table.height - 16))

    furn = imgs["prop_furnace.png"].resize((148, 138), Image.Resampling.NEAREST)
    frac = imgs["prop_fractionator.png"].resize((116, 122), Image.Resampling.NEAREST)
    anv = imgs["prop_anvil.png"].resize((128, 106), Image.Resampling.NEAREST)
    merc = imgs["prop_merchant.png"].resize((122, 94), Image.Resampling.NEAREST)

    bg.alpha_composite(furn, ((PW - furn.width) // 2, 72))
    bg.alpha_composite(frac, (12, 108))
    bg.alpha_composite(anv, (PW - anv.width - 12, 124))
    bg.alpha_composite(merc, ((PW - merc.width) // 2, 196))

    PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)
    bg.save(PREVIEW_PATH, optimize=True)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    outputs = {
        "table_counter.png": render_table_counter(),
        "prop_fractionator.png": render_prop_fractionator(),
        "prop_furnace.png": render_prop_furnace(),
        "prop_anvil.png": render_prop_anvil(),
        "prop_merchant.png": render_prop_merchant(),
    }
    for name, img in outputs.items():
        p = OUT_DIR / name
        img.save(p, optimize=True)
        print(f"Saved {name:<24} {img.width}x{img.height} ({p.stat().st_size/1024:.1f} KB)")
    build_preview(outputs)
    print(f"Preview saved to {PREVIEW_PATH}")


if __name__ == "__main__":
    main()
