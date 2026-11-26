#!/usr/bin/env python3
"""Generate plugin/assets/logo.png (512) and icon.png (256) with Pillow.

Flat vector style: emerald rounded square, gold crescent, three gold dots
(a triliteral root). Drawn at 4x and downsampled for clean edges.
Usage: python3 scripts/make-icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

EMERALD, GOLD = (0x14, 0x45, 0x32), (0xE0, 0xB0, 0x50)
OUT = Path(__file__).resolve().parent.parent / "plugin" / "assets"


def render(size: int) -> Image.Image:
    s = size * 4
    u = s / 100  # design units on a 100x100 grid
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=22 * u, fill=EMERALD)
    # Crescent: gold disc with an emerald disc offset up-right cut out of it.
    cx, cy, r = 50 * u, 42 * u, 24 * u
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GOLD)
    ox, oy, r2 = cx + 10 * u, cy - 5 * u, 20 * u
    d.ellipse([ox - r2, oy - r2, ox + r2, oy + r2], fill=EMERALD)
    # Three root-letter dots.
    for x in (36, 50, 64):
        dr = 4.6 * u
        d.ellipse([x * u - dr, 79 * u - dr, x * u + dr, 79 * u + dr], fill=GOLD)
    return img.resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
for name, size in (("logo.png", 512), ("icon.png", 256)):
    # Quantize to a tiny palette so the flat art stays small (icon < 10 KB).
    render(size).quantize(colors=16, method=Image.FASTOCTREE).save(OUT / name, optimize=True)
    print(name, size, (OUT / name).stat().st_size, "bytes")
