"""Slice the six original room plates into their shipped, indexed pixel grids."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
NAMES = ("merchant", "relic", "archive", "foundry", "training", "observatory")

def main():
    source = ROOT / "docs/design/full-pixel/source/rooms.png"
    target = ROOT / "assets/pixel-production/rooms"
    target.mkdir(exist_ok=True, parents=True)
    with Image.open(source) as original:
        if original.size != (1536, 1024):
            raise ValueError(f"Expected six 512px plates, got {original.size}")
        small = original.convert("RGB").resize((768, 512), Image.Resampling.BOX)
        atlas = small.quantize(colors=48, dither=Image.Dither.NONE)
        for index, name in enumerate(NAMES):
            x, y = (index % 3) * 256, (index // 3) * 256
            atlas.crop((x, y, x + 256, y + 256)).save(target / (name + ".png"), optimize=True)
if __name__ == "__main__":
    main()
