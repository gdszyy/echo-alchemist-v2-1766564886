"""Build original, palette-indexed pixel-art UI assets with Pillow.

The runtime art is drawn from integer geometry and saved with transparent edges.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets/pixel-production/instruments'

RGBA = tuple[int, int, int, int]

# A deliberately small, fixed palette.  Every runtime asset may use colors only
# from this table plus fully transparent pixels.
PALETTE_HEX = {
    "void": "#050b14",
    "ink": "#0b1727",
    "panel": "#13283d",
    "panel_hi": "#203e58",
    "steel": "#425a72",
    "steel_hi": "#8195aa",
    "cream": "#f6e4b5",
    "gold": "#f2bd54",
    "gold_dark": "#a96b26",
    "teal_dark": "#0d665f",
    "teal": "#2ac7b5",
    "teal_hi": "#99fff0",
    "violet_dark": "#39336f",
    "violet": "#8a7ee8",
    "red_dark": "#641f31",
    "red": "#d6475d",
    "red_hi": "#ff99a5",
    "amber": "#f5a537",
    "amber_hi": "#ffe19b",
    "white": "#f7fbff",
}

TRANSPARENT: RGBA = (0, 0, 0, 0)
PALETTE: dict[str, RGBA] = {
    name: tuple(bytes.fromhex(hex_color.removeprefix("#"))) + (255,)
    for name, hex_color in PALETTE_HEX.items()
}
PALETTE_RGBS = {value[:3] for value in PALETTE.values()}


@dataclass(frozen=True)
class ArtSpec:
    name: str
    group: str
    role: str
    builder: Callable[[], Image.Image]


def color(name: str) -> RGBA:
    return PALETTE[name]


def logical_canvas(width: int, height: int, scale: int) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    """Create a transparent logical grid that will later be scaled nearest-neighbor."""
    image = Image.new("RGBA", (width // scale, height // scale), TRANSPARENT)
    return image, ImageDraw.Draw(image)


def finalize(image: Image.Image, scale: int) -> Image.Image:
    width, height = image.size
    return image.resize((width * scale, height * scale), Image.Resampling.NEAREST)


def polygon(draw: ImageDraw.ImageDraw, points: list[tuple[int, int]], fill: str, outline: str | None = None) -> None:
    draw.polygon(points, fill=color(fill), outline=color(outline) if outline else None)


def rect(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], fill: str, outline: str | None = None, width: int = 1) -> None:
    draw.rectangle(box, fill=color(fill), outline=color(outline) if outline else None, width=width)


def rounded(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    radius: int,
    fill: str | None = None,
    outline: str | None = None,
    width: int = 1,
) -> None:
    draw.rounded_rectangle(
        box,
        radius=radius,
        fill=color(fill) if fill else None,
        outline=color(outline) if outline else None,
        width=width,
    )


def ellipse(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    fill: str | None = None,
    outline: str | None = None,
    width: int = 1,
) -> None:
    draw.ellipse(
        box,
        fill=color(fill) if fill else None,
        outline=color(outline) if outline else None,
        width=width,
    )


def line(
    draw: ImageDraw.ImageDraw,
    points: list[tuple[int, int]],
    fill: str,
    width: int = 1,
) -> None:
    draw.line(points, fill=color(fill), width=width)


def pixel_ring(
    draw: ImageDraw.ImageDraw,
    cx: int,
    cy: int,
    radius: int,
    fill_name: str,
    count: int,
    size: int = 1,
    phase: float = 0.0,
) -> None:
    """Draw a deliberately blocky dashed ring without subpixel strokes."""
    half = x_offset = size // 2
    for index in range(count):
        angle = phase + (math.tau * index / count)
        x = round(cx + math.cos(angle) * radius) - half
        y = round(cy + math.sin(angle) * radius) - half
        rect(draw, (x, y, x + size - 1, y + size - 1), fill_name)
    del x_offset


def diamond_points(cx: int, cy: int, radius: int) -> list[tuple[int, int]]:
    return [(cx, cy - radius), (cx + radius, cy), (cx, cy + radius), (cx - radius, cy)]


def star_points(cx: int, cy: int, outer: int, inner: int, points: int = 8) -> list[tuple[int, int]]:
    result: list[tuple[int, int]] = []
    for index in range(points * 2):
        radius = outer if index % 2 == 0 else inner
        angle = -math.pi / 2 + math.pi * index / points
        result.append((round(cx + math.cos(angle) * radius), round(cy + math.sin(angle) * radius)))
    return result


def draw_gear(draw: ImageDraw.ImageDraw, cx: int, cy: int, radius: int) -> None:
    for angle in range(0, 360, 45):
        radians = math.radians(angle)
        x = round(cx + math.cos(radians) * (radius + 3))
        y = round(cy + math.sin(radians) * (radius + 3))
        rect(draw, (x - 2, y - 2, x + 2, y + 2), "steel_hi", "gold_dark")
    ellipse(draw, (cx - radius, cy - radius, cx + radius, cy + radius), "steel", "cream", 2)
    ellipse(
        draw,
        (cx - radius + 5, cy - radius + 5, cx + radius - 5, cy + radius - 5),
        "ink",
        "teal",
        2,
    )
    ellipse(draw, (cx - 4, cy - 4, cx + 4, cy + 4), "gold", "teal_hi")


def make_furnace() -> Image.Image:
    image, draw = logical_canvas(256, 256, 4)
    cx, cy = 32, 32
    outer = [(32, 4), (49, 10), (58, 22), (58, 42), (49, 54), (32, 60), (15, 54), (6, 42), (6, 22), (15, 10)]
    inner = [(32, 8), (47, 14), (54, 24), (54, 40), (47, 50), (32, 56), (17, 50), (10, 40), (10, 24), (17, 14)]
    polygon(draw, outer, "ink", "gold_dark")
    polygon(draw, inner, "panel", "steel")
    for angle in (0, 90, 180, 270):
        radians = math.radians(angle)
        x = round(cx + math.cos(radians) * 23)
        y = round(cy + math.sin(radians) * 23)
        rect(draw, (x - 2, y - 2, x + 2, y + 2), "gold", "gold_dark")
    for angle in (45, 135, 225, 315):
        radians = math.radians(angle)
        x = round(cx + math.cos(radians) * 21)
        y = round(cy + math.sin(radians) * 21)
        rect(draw, (x - 1, y - 1, x + 1, y + 1), "teal", "teal_dark")
    ellipse(draw, (8, 8, 56, 56), None, "steel", 2)
    pixel_ring(draw, cx, cy, 21, "teal_dark", 24, size=2, phase=0.08)
    ellipse(draw, (13, 13, 51, 51), "void", "teal_dark", 2)
    ellipse(draw, (18, 18, 46, 46), "panel", "gold_dark", 1)
    # Crucible: a stepped bowl with a luminous teal heart.
    polygon(draw, [(23, 28), (41, 28), (38, 43), (26, 43)], "steel", "cream")
    rect(draw, (25, 31, 39, 34), "teal_dark")
    rect(draw, (27, 35, 37, 39), "teal")
    rect(draw, (30, 31, 34, 34), "teal_hi")
    polygon(draw, diamond_points(32, 24, 8), "gold_dark", "cream")
    polygon(draw, diamond_points(32, 24, 5), "gold", "teal_hi")
    rect(draw, (30, 22, 33, 26), "cream")
    line(draw, [(23, 18), (26, 16), (29, 18)], "teal_hi")
    line(draw, [(35, 16), (38, 18), (41, 16)], "teal")
    # Side gauges.
    rect(draw, (13, 45, 17, 48), "red", "red_dark")
    rect(draw, (47, 45, 51, 48), "teal", "teal_dark")
    return finalize(image, 4)


def make_circle(state: str) -> Image.Image:
    image, draw = logical_canvas(192, 192, 4)
    cx = cy = 24
    if state == "rejected":
        ellipse(draw, (4, 4, 44, 44), None, "red_dark", 2)
        pixel_ring(draw, cx, cy, 19, "red", 18, size=2, phase=0.12)
        ellipse(draw, (10, 10, 38, 38), "void", "red_dark", 1)
        # Broken inner ring and three clear fractures.
        for start, end in ((0, 55), (85, 165), (195, 305)):
            draw.arc((10, 10, 38, 38), start=start, end=end, fill=color("red"), width=1)
        line(draw, [(14, 18), (19, 23), (17, 28)], "red_hi", 2)
        line(draw, [(34, 15), (29, 21), (31, 26)], "red", 2)
        line(draw, [(21, 35), (24, 29), (29, 34)], "red_hi", 2)
        polygon(draw, [(20, 14), (28, 20), (34, 16), (36, 26), (30, 24), (31, 35), (23, 30), (18, 35), (16, 27), (19, 25)], "red_dark", "red")
        line(draw, [(24, 14), (22, 21), (27, 25), (24, 34)], "red_hi")
        for x, y in ((5, 24), (43, 24), (24, 5), (24, 43)):
            line(draw, [(x - 1, y), (x + 1, y)], "red")
    else:
        heavy = state in {"active", "stable"}
        ellipse(draw, (4, 4, 44, 44), None, "teal_dark", 2 if heavy else 1)
        pixel_ring(draw, cx, cy, 19, "gold_dark" if state == "normal" else "gold", 24, size=2)
        ellipse(draw, (9, 9, 39, 39), "void", "gold_dark", 1)
        ellipse(draw, (12, 12, 36, 36), None, "teal", 1)
        if state == "normal":
            pixel_ring(draw, cx, cy, 14, "teal_dark", 16, size=1, phase=0.15)
            polygon(draw, diamond_points(cx, cy, 5), "teal_dark", "teal")
            rect(draw, (23, 20, 25, 25), "steel_hi")
        elif state == "stable":
            ellipse(draw, (15, 15, 33, 33), None, "teal", 1)
            pixel_ring(draw, cx, cy, 11, "teal_hi", 12, size=1, phase=0.1)
            # Alembic/drop glyph: stable enough to settle into a vessel.
            polygon(draw, [(24, 16), (28, 22), (27, 29), (21, 29), (20, 22)], "teal_dark", "teal_hi")
            rect(draw, (22, 23, 26, 27), "teal")
            rect(draw, (23, 24, 25, 26), "cream")
        else:
            ellipse(draw, (14, 14, 34, 34), None, "teal_hi", 2)
            pixel_ring(draw, cx, cy, 12, "gold", 12, size=1, phase=0.22)
            polygon(draw, star_points(cx, cy, 9, 4, 8), "gold", "cream")
            polygon(draw, diamond_points(cx, cy, 4), "teal_hi", "white")
            for angle in range(45, 360, 90):
                radians = math.radians(angle)
                line(
                    draw,
                    [
                        (round(cx + math.cos(radians) * 7), round(cy + math.sin(radians) * 7)),
                        (round(cx + math.cos(radians) * 11), round(cy + math.sin(radians) * 11)),
                    ],
                    "cream",
                )
        for x, y, color_name in ((24, 4, "teal"), (44, 24, "gold"), (24, 44, "teal"), (4, 24, "gold")):
            polygon(draw, diamond_points(x, y, 2), color_name, "void")
    return finalize(image, 4)


def make_collapse() -> Image.Image:
    image, draw = logical_canvas(192, 192, 4)
    # Faceted smoke, with empty channels between chunks so it reads as rupture.
    polygon(draw, [(8, 29), (13, 19), (20, 16), (24, 20), (30, 14), (40, 20), (39, 29), (33, 33), (20, 31)], "ink", "steel")
    polygon(draw, [(9, 33), (18, 31), (23, 36), (17, 43), (8, 40)], "panel", "ink")
    polygon(draw, [(26, 31), (39, 29), (42, 37), (35, 43), (27, 40)], "panel", "ink")
    polygon(draw, [(15, 12), (22, 7), (29, 9), (32, 15), (27, 19), (19, 18)], "panel_hi", "red_dark")
    polygon(draw, [(29, 18), (36, 16), (42, 21), (41, 27), (34, 29), (31, 24)], "ink", "red")
    polygon(draw, [(13, 30), (18, 28), (23, 31), (18, 36)], "red_dark")
    polygon(draw, [(25, 30), (33, 29), (36, 34), (30, 38)], "red_dark")
    # Red collapse cracks: broken, downward energy.
    line(draw, [(16, 21), (20, 25), (18, 30)], "red_hi", 2)
    line(draw, [(23, 18), (27, 23), (26, 29)], "red", 2)
    line(draw, [(31, 22), (29, 27), (34, 32)], "red_hi", 1)
    line(draw, [(18, 36), (20, 40), (18, 43)], "red", 1)
    line(draw, [(28, 35), (30, 40), (35, 42)], "red_hi", 1)
    for x, y, size_name in ((8, 12, "steel"), (40, 10, "teal_dark"), (43, 38, "red_dark"), (5, 41, "red")):
        rect(draw, (x, y, x + 2, y + 2), size_name)
    return finalize(image, 4)


def make_bottle_slot() -> Image.Image:
    image, draw = logical_canvas(128, 128, 2)
    # Mechanical nest rather than a generic rectangular frame.
    polygon(draw, [(8, 18), (14, 11), (24, 11), (28, 18), (28, 26), (24, 30), (12, 30), (8, 25)], "panel", "steel")
    polygon(draw, [(26, 10), (39, 10), (42, 17), (39, 23), (26, 23), (23, 17)], "ink", "gold_dark")
    rect(draw, (19, 27, 44, 31), "steel", "cream")
    rect(draw, (24, 5, 39, 10), "gold_dark", "gold")
    # Cork and neck.
    rect(draw, (27, 7, 36, 11), "gold", "cream")
    rect(draw, (29, 12, 34, 16), "panel_hi", "teal_hi")
    # Bottle silhouette with a stepped shoulder and open glass.
    polygon(draw, [(29, 15), (34, 15), (34, 20), (39, 24), (42, 31), (39, 43), (24, 43), (21, 31), (24, 24), (29, 20)], "teal_dark", "teal_hi")
    polygon(draw, [(25, 27), (38, 27), (40, 31), (38, 40), (25, 40), (23, 31)], "teal", "cream")
    rect(draw, (26, 32, 37, 38), "teal_hi")
    line(draw, [(26, 25), (23, 29), (23, 35)], "cream")
    line(draw, [(31, 17), (31, 24)], "white")
    # Base rails.
    rect(draw, (8, 44, 16, 48), "steel", "gold_dark")
    rect(draw, (47, 44, 55, 48), "steel", "gold_dark")
    rect(draw, (14, 46, 50, 49), "panel_hi", "ink")
    rect(draw, (9, 32, 12, 40), "teal_dark")
    rect(draw, (51, 32, 54, 40), "teal_dark")
    return finalize(image, 4)


def make_unknown_core() -> Image.Image:
    image, draw = logical_canvas(128, 128, 2)
    ellipse(draw, (4, 4, 44, 44), "void", "gold_dark", 2)
    ellipse(draw, (8, 8, 40, 40), None, "teal_dark", 1)
    pixel_ring(draw, 24, 24, 18, "steel", 16, size=2, phase=0.12)
    # Hollow crystal asks "unidentified" without using text.
    polygon(draw, [(24, 9), (36, 20), (32, 39), (24, 43), (15, 36), (12, 21)], "panel", "teal")
    polygon(draw, diamond_points(24, 25, 10), "ink", "cream")
    polygon(draw, diamond_points(24, 25, 7), "teal_dark", "teal_hi")
    rect(draw, (22, 19, 26, 27), "teal_hi")
    rect(draw, (22, 29, 26, 31), "cream")
    rect(draw, (19, 22, 21, 25), "gold")
    rect(draw, (27, 24, 29, 28), "gold")
    line(draw, [(24, 5), (24, 8)], "cream")
    line(draw, [(43, 24), (46, 24)], "steel_hi")
    return finalize(image, 4)


def make_unknown_link() -> Image.Image:
    image, draw = logical_canvas(96, 24, 2)
    # Dark tube with mechanical collars and a periodic energy channel.
    rect(draw, (1, 4, 46, 5), "gold_dark")
    rect(draw, (1, 9, 46, 10), "gold_dark")
    rect(draw, (2, 6, 45, 7), "teal_dark")
    rect(draw, (3, 7, 44, 8), "teal")
    for x in (4, 12, 20, 28, 36, 43):
        rect(draw, (x, 5, x + 3, 8), "panel_hi", "cream")
        rect(draw, (x + 1, 6, x + 2, 7), "teal_hi")
    rect(draw, (1, 3, 3, 10), "steel", "gold")
    rect(draw, (44, 3, 46, 10), "steel", "gold")
    rect(draw, (7, 2, 8, 3), "cream")
    rect(draw, (24, 2, 25, 3), "cream")
    rect(draw, (41, 2, 42, 3), "cream")
    return finalize(image, 2)


def make_settings() -> Image.Image:
    image, draw = logical_canvas(64, 64, 2)
    ellipse(draw, (2, 2, 29, 29), "void", "steel_hi", 1)
    draw_gear(draw, 16, 16, 8)
    return finalize(image, 2)


def make_speed(state: str) -> Image.Image:
    image, draw = logical_canvas(64, 64, 2)
    accent = {"slow": "violet", "1": "teal", "2": "teal_hi", "3": "amber"}[state]
    dark = {"slow": "violet_dark", "1": "teal_dark", "2": "teal_dark", "3": "gold_dark"}[state]
    ellipse(draw, (2, 2, 29, 29), "ink", "steel_hi", 1)
    ellipse(draw, (5, 5, 26, 26), "panel", dark, 1)
    if state == "slow":
        # A resting crescent plus a single small, closed speed channel.
        ellipse(draw, (10, 8, 24, 22), "violet", "cream")
        ellipse(draw, (14, 6, 27, 20), "panel")
        rect(draw, (7, 23, 23, 25), "violet_dark", accent)
        rect(draw, (11, 24, 19, 25), "violet")
    else:
        count = int(state)
        start_x = 8 + (3 - count) * 2
        for index in range(count):
            x = start_x + index * 5
            polygon(draw, [(x, 8), (x + 6, 15), (x, 22), (x + 2, 15)], accent, "cream")
        rect(draw, (7, 23, 24, 25), dark, accent)
        rect(draw, (9, 24, 22 if count < 3 else 25, 24), accent)
    rect(draw, (14, 3, 17, 5), "gold", "gold_dark")
    rect(draw, (26, 14, 28, 17), "gold", "gold_dark")
    return finalize(image, 2)


def make_skip() -> Image.Image:
    image, draw = logical_canvas(128, 64, 4)
    rounded(draw, (2, 4, 29, 11), 3, "ink", "steel_hi")
    rect(draw, (5, 6, 27, 6), "panel_hi")
    # A forward leap with three readable lanes and a landing mark.
    polygon(draw, [(7, 7), (12, 3), (17, 7), (23, 7), (23, 9), (17, 9), (12, 6)], "teal_dark", "teal_hi")
    polygon(draw, [(15, 6), (21, 3), (27, 6), (27, 9), (21, 8), (18, 9)], "teal", "cream")
    polygon(draw, [(21, 8), (25, 6), (29, 8), (29, 10), (24, 9)], "gold", "cream")
    rect(draw, (6, 10, 9, 11), "steel")
    rect(draw, (13, 10, 16, 11), "steel")
    rect(draw, (20, 10, 23, 11), "steel")
    return finalize(image, 4)


def make_skill_editor() -> Image.Image:
    image, draw = logical_canvas(64, 64, 2)
    ellipse(draw, (2, 2, 29, 29), "void", "steel_hi")
    # Diagonal wrench, plus two adjustable nodes.
    line(draw, [(9, 22), (22, 9)], "gold", 4)
    line(draw, [(10, 21), (21, 10)], "cream", 1)
    ellipse(draw, (5, 20, 11, 26), "gold_dark", "cream")
    ellipse(draw, (20, 5, 26, 11), "gold_dark", "cream")
    ellipse(draw, (7, 22, 9, 24), "void")
    ellipse(draw, (22, 7, 24, 9), "void")
    polygon(draw, diamond_points(22, 22, 5), "teal", "teal_hi")
    rect(draw, (21, 18, 23, 21), "cream")
    rect(draw, (8, 8, 10, 10), "teal_dark")
    return finalize(image, 2)


def make_cooldown() -> Image.Image:
    image, draw = logical_canvas(64, 64, 2)
    ellipse(draw, (3, 3, 28, 28), "void", "steel", 1)
    # Shadowed clock face with only a crescent of remaining time.
    ellipse(draw, (6, 6, 25, 25), "ink", "panel_hi")
    polygon(draw, [(16, 16), (16, 6), (25, 6), (25, 16), (26, 19), (22, 25), (16, 25)], "void")
    ellipse(draw, (10, 10, 22, 22), None, "red_dark", 1)
    line(draw, [(16, 16), (16, 9)], "steel_hi", 1)
    line(draw, [(16, 16), (21, 18)], "steel_hi", 1)
    line(draw, [(20, 8), (23, 11), (20, 14), (23, 17), (20, 20)], "red_hi", 1)
    rect(draw, (15, 5, 17, 7), "gold")
    return finalize(image, 2)


def make_track(name: str) -> Image.Image:
    scale = 4
    if name == "gathering_charge_track":
        image, draw = logical_canvas(128, 16, 4)
        rounded(draw, (1, 1, 30, 2), 1, "void", "gold_dark")
        for x in (4, 10, 16, 22, 27):
            rect(draw, (x, 1, x, 2), "steel")
        rect(draw, (1, 1, 1, 2), "gold", "cream")
        rect(draw, (30, 1, 30, 2), "gold", "cream")
    elif name == "gathering_charge_fill":
        image, draw = logical_canvas(128, 16, 4)
        rect(draw, (1, 1, 30, 2), "teal_dark")
        rect(draw, (1, 1, 30, 1), "teal")
        for x in range(1, 31, 5):
            rect(draw, (x, 1, x + 1, 1), "teal_hi")
    elif name == "skill_charge_actual_fill":
        image, draw = logical_canvas(192, 12, 1)
        scale = 1
        rect(draw, (1, 1, 190, 10), "teal_dark")
        rect(draw, (1, 2, 190, 9), "teal")
        for x in range(1, 191, 32):
            rect(draw, (x, 2, min(x + 15, 190), 3), "teal_hi")
        rect(draw, (1, 1, 190, 1), "teal_hi")
    elif name == "skill_charge_temp_fill":
        image, draw = logical_canvas(192, 12, 1)
        scale = 1
        rect(draw, (1, 1, 190, 10), "gold_dark")
        rect(draw, (1, 2, 190, 9), "amber")
        for x in range(2, 191, 24):
            polygon(draw, [(x, 9), (x + 8, 2), (x + 12, 2), (x + 4, 9)], "amber_hi")
        rect(draw, (1, 1, 190, 1), "amber_hi")
    else:
        raise ValueError(name)
    return finalize(image, scale)


def make_crystal(full: bool) -> Image.Image:
    image, draw = logical_canvas(64, 64, 2)
    ellipse(draw, (3, 3, 28, 28), "ink", "gold_dark", 1)
    pixel_ring(draw, 16, 16, 11, "steel", 12, size=1)
    outer = [(16, 4), (25, 13), (23, 24), (16, 29), (9, 24), (7, 13)]
    inner = [(16, 7), (22, 14), (21, 22), (16, 26), (11, 22), (10, 14)]
    polygon(draw, outer, "panel", "gold")
    if full:
        polygon(draw, inner, "teal_dark", "teal_hi")
        polygon(draw, diamond_points(16, 17, 6), "teal", "cream")
        polygon(draw, diamond_points(16, 17, 3), "teal_hi", "white")
        line(draw, [(16, 3), (16, 1)], "gold")
        line(draw, [(29, 16), (30, 16)], "gold")
    else:
        polygon(draw, inner, "ink", "teal_dark")
        line(draw, [(16, 8), (16, 25)], "steel")
        line(draw, [(11, 14), (21, 21)], "panel_hi")
        rect(draw, (15, 16, 17, 19), "steel_hi")
    return finalize(image, 2)


def make_burst() -> Image.Image:
    image, draw = logical_canvas(128, 128, 2)
    cx = cy = 32
    for radius, count, color_name in ((25, 16, "gold_dark"), (20, 12, "teal"), (14, 8, "gold")):
        pixel_ring(draw, cx, cy, radius, color_name, count, size=2, phase=0.14)
    polygon(draw, star_points(cx, cy, 11, 5, 8), "gold", "cream")
    polygon(draw, diamond_points(cx, cy, 5), "teal_hi", "white")
    for angle in range(0, 360, 45):
        radians = math.radians(angle)
        inner = 13
        outer = 27 if angle % 90 else 30
        line(
            draw,
            [
                (round(cx + math.cos(radians) * inner), round(cy + math.sin(radians) * inner)),
                (round(cx + math.cos(radians) * outer), round(cy + math.sin(radians) * outer)),
            ],
            "cream" if angle % 90 == 0 else "teal",
        )
    return finalize(image, 2)


def make_ammo_slot() -> Image.Image:
    image, draw = logical_canvas(64, 64, 2)
    polygon(draw, [(3, 9), (9, 3), (23, 3), (29, 9), (29, 23), (23, 29), (9, 29), (3, 23)], "ink", "steel")
    polygon(draw, [(6, 10), (10, 6), (22, 6), (26, 10), (26, 22), (22, 26), (10, 26), (6, 22)], "panel", "gold_dark")
    rect(draw, (8, 8, 10, 10), "steel_hi")
    rect(draw, (22, 8, 24, 10), "steel_hi")
    rect(draw, (8, 22, 10, 24), "steel_hi")
    rect(draw, (22, 22, 24, 24), "steel_hi")
    polygon(draw, [(12, 12), (20, 12), (23, 15), (23, 20), (19, 24), (13, 20), (11, 15)], "void", "teal_dark")
    line(draw, [(14, 20), (18, 15), (20, 18)], "teal")
    return finalize(image, 2)


def make_attr_slot() -> Image.Image:
    image, draw = logical_canvas(64, 64, 2)
    ellipse(draw, (2, 2, 29, 29), "ink", "gold_dark", 2)
    ellipse(draw, (6, 6, 25, 25), "panel", "steel", 1)
    pixel_ring(draw, 16, 16, 11, "teal_dark", 12, size=1)
    polygon(draw, diamond_points(16, 16, 7), "void", "teal")
    polygon(draw, diamond_points(16, 16, 4), "teal_dark", "teal_hi")
    rect(draw, (15, 12, 17, 15), "cream")
    rect(draw, (15, 18, 17, 20), "gold")
    return finalize(image, 2)


def make_rune_slot(state: str) -> Image.Image:
    image, draw = logical_canvas(64, 64, 2)
    if state == "highlight":
        pixel_ring(draw, 16, 16, 13, "violet", 16, size=1, phase=0.1)
        pixel_ring(draw, 16, 16, 10, "teal_hi", 12, size=1, phase=0.2)
        for angle in range(0, 360, 45):
            radians = math.radians(angle)
            line(
                draw,
                [
                    (round(16 + math.cos(radians) * 10), round(16 + math.sin(radians) * 10)),
                    (round(16 + math.cos(radians) * 14), round(16 + math.sin(radians) * 14)),
                ],
                "cream",
            )
        polygon(draw, diamond_points(16, 16, 6), "violet_dark", "teal_hi")
        return finalize(image, 2)
    fill = {"idle": "ink", "hover": "panel", "filled": "teal_dark"}[state]
    edge = {"idle": "steel", "hover": "teal_hi", "filled": "gold"}[state]
    polygon(draw, [(5, 2), (27, 2), (30, 6), (30, 26), (26, 30), (6, 30), (2, 26), (2, 6)], "void", edge)
    polygon(draw, [(6, 4), (26, 4), (28, 7), (28, 25), (25, 28), (7, 28), (4, 25), (4, 7)], fill, "panel_hi")
    polygon(draw, diamond_points(16, 16, 7), "void" if state != "filled" else "teal", edge)
    if state == "hover":
        line(draw, [(16, 7), (16, 13)], "cream")
        line(draw, [(16, 19), (16, 25)], "cream")
    elif state == "filled":
        polygon(draw, star_points(16, 16, 6, 2, 4), "gold", "cream")
        rect(draw, (15, 15, 17, 17), "teal_hi")
    else:
        rect(draw, (15, 15, 17, 17), "steel")
    return finalize(image, 2)


def make_sp_gem(full: bool) -> Image.Image:
    image, draw = logical_canvas(32, 32, 2)
    outer = [(8, 1), (14, 7), (14, 10), (11, 14), (8, 14), (2, 8), (2, 5)]
    if full:
        polygon(draw, outer, "teal", "cream")
        polygon(draw, diamond_points(8, 8, 5), "teal_hi", "white")
        rect(draw, (7, 4, 9, 7), "cream")
        rect(draw, (5, 8, 11, 8), "teal_dark")
    else:
        polygon(draw, outer, "ink", "steel")
        polygon(draw, diamond_points(8, 8, 5), "panel", "teal_dark")
        rect(draw, (7, 5, 9, 7), "steel_hi")
    return finalize(image, 2)


def make_hex_gem(full: bool) -> Image.Image:
    image, draw = logical_canvas(48, 32, 2)
    polygon(draw, [(4, 7), (8, 3), (16, 3), (20, 7), (20, 10), (16, 14), (8, 14), (4, 10)], "void", "gold_dark")
    if full:
        polygon(draw, [(5, 7), (9, 4), (15, 4), (19, 7), (15, 13), (9, 13)], "teal", "cream")
        polygon(draw, [(9, 7), (12, 5), (16, 7), (12, 11)], "teal_hi", "white")
        rect(draw, (11, 3, 13, 4), "cream")
    else:
        polygon(draw, [(5, 7), (9, 4), (15, 4), (19, 7), (15, 13), (9, 13)], "panel", "teal_dark")
        line(draw, [(9, 7), (15, 7)], "steel")
        rect(draw, (11, 6, 13, 8), "steel_hi")
    return finalize(image, 2)


SPECS: list[ArtSpec] = [
    ArtSpec("potion_alchemy_furnace_runtime", "药剂炼成", "炼成炉盘/操作核心", make_furnace),
    ArtSpec("potion_circle_normal_runtime", "药剂炼成", "基础法阵/待投料", lambda: make_circle("normal")),
    ArtSpec("potion_circle_active_runtime", "药剂炼成", "成纹法阵/高活跃", lambda: make_circle("active")),
    ArtSpec("potion_circle_stable_runtime", "药剂炼成", "CSS 现有稳定法阵兼容 stem", lambda: make_circle("stable")),
    ArtSpec("potion_circle_rejected_runtime", "药剂炼成", "配方拒绝/断裂法阵", lambda: make_circle("rejected")),
    ArtSpec("potion_collapse_smoke_runtime", "药剂炼成", "崩溃烟雾与红色裂纹", make_collapse),
    ArtSpec("potion_bottle_slot_runtime", "药剂炼成", "药瓶槽位与液体容器", make_bottle_slot),
    ArtSpec("potion_unknown_core_runtime", "药剂炼成", "未知核心/空晶核", make_unknown_core),
    ArtSpec("potion_unknown_link_runtime", "药剂炼成", "未知节点连接管", make_unknown_link),
    ArtSpec("settings_btn_32", "操作", "设置齿轮", make_settings),
    ArtSpec("speed_btn_xslow", "操作", "慢速：月相与单通道", lambda: make_speed("slow")),
    ArtSpec("speed_btn_x1", "操作", "一倍速：单箭头", lambda: make_speed("1")),
    ArtSpec("speed_btn_x2", "操作", "二倍速：双箭头", lambda: make_speed("2")),
    ArtSpec("speed_btn_x3", "操作", "三倍速：三箭头", lambda: make_speed("3")),
    ArtSpec("skip_btn_metal", "操作", "跳过：跃进踏板", make_skip),
    ArtSpec("skill_editor_button", "操作", "技能编辑：扳手与节点", make_skill_editor),
    ArtSpec("skill_cooldown_overlay", "操作", "技能冷却：残缺表盘", make_cooldown),
    ArtSpec("gathering_charge_track", "充能", "聚合充能轨道", lambda: make_track("gathering_charge_track")),
    ArtSpec("gathering_charge_fill", "充能", "聚合充能填充", lambda: make_track("gathering_charge_fill")),
    ArtSpec("skill_charge_actual_fill", "充能", "技能持久充能填充", lambda: make_track("skill_charge_actual_fill")),
    ArtSpec("skill_charge_temp_fill", "充能", "技能临时充能填充", lambda: make_track("skill_charge_temp_fill")),
    ArtSpec("skill_charge_crystal_empty", "充能", "充能水晶空槽", lambda: make_crystal(False)),
    ArtSpec("skill_charge_crystal_full", "充能", "充能水晶满槽", lambda: make_crystal(True)),
    ArtSpec("skill_charge_burst", "充能", "充能完成爆发", make_burst),
    ArtSpec("ammo_queue_slot", "槽位/宝石", "弹药队列槽", make_ammo_slot),
    ArtSpec("replace_card_attr_slot", "槽位/宝石", "属性圆形槽", make_attr_slot),
    ArtSpec("rune_slot_idle", "槽位/宝石", "符文槽空闲", lambda: make_rune_slot("idle")),
    ArtSpec("rune_slot_hover", "槽位/宝石", "符文槽悬停", lambda: make_rune_slot("hover")),
    ArtSpec("rune_slot_filled", "槽位/宝石", "符文槽已填充", lambda: make_rune_slot("filled")),
    ArtSpec("rune_slot_highlight", "槽位/宝石", "符文放置高光", lambda: make_rune_slot("highlight")),
    ArtSpec("sp_gem_empty_32", "槽位/宝石", "SP 宝石空槽", lambda: make_sp_gem(False)),
    ArtSpec("sp_gem_full_32", "槽位/宝石", "SP 宝石满格", lambda: make_sp_gem(True)),
    ArtSpec("skill_sp_gem_hex_empty_runtime_candidate", "槽位/宝石", "技能六角 SP 空槽", lambda: make_hex_gem(False)),
    ArtSpec("skill_sp_gem_hex_full_runtime_candidate", "槽位/宝石", "技能六角 SP 满格", lambda: make_hex_gem(True)),
]

def main():
    ASSETS.mkdir(exist_ok=True, parents=True)
    for spec in SPECS:
        art = spec.builder()
        art.save(ASSETS / (spec.name + '.png'), optimize=True)

if __name__ == '__main__':
    main()
