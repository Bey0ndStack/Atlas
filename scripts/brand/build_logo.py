#!/usr/bin/env python3
"""Builds the Atlas logo assets with all text converted to outlines (no font dependency).

Inputs: Kalam 700 (scripts/brand/kalam-latin-700-normal.woff, OFL) and Instrument Sans Regular
(scripts/brand). Outputs: public/brand/*.svg, public/favicon.svg and
src/components/brand/logo-geometry.ts for the inline React logo. Spec: Atlas design skill §0.

Usage: python3 scripts/brand/build_logo.py
"""
import json, math, os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
KALAM = TTFont(os.path.join(ROOT, "scripts/brand/kalam-latin-700-normal.woff"))
INSTR = TTFont(os.path.join(ROOT, "scripts/brand/InstrumentSans-Regular.ttf"))

def text_path(font, text, size, x0=0.0, baseline=0.0):
    """Returns (svg path d, bounds) for text at font-size `size`, baseline at y=baseline (SVG coords)."""
    gs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    upm = font["head"].unitsPerEm
    s = size / upm
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    bpen = BoundsPen(gs)
    x = 0
    kern = {}
    for ch in text:
        g = cmap[ord(ch)]
        t = (s, 0, 0, -s, x0 + x * s, baseline)
        gs[g].draw(TransformPen(pen, t))
        gs[g].draw(TransformPen(bpen, t))
        x += hmtx[g][0]
    return pen.getCommands(), bpen.bounds, x * s

# ---- geometry (28px mark base unit) ----
M = 28.0
R = M * 0.25
# mark letter: Kalam "A" at 68% of box, optically centered, nudged down 6%
_, b, _ = text_path(KALAM, "A", M * 0.68)
gx = (M - (b[2] - b[0])) / 2 - b[0]
gy = (M - (b[3] - b[1])) / 2 - b[1] + M * 0.06
mark_d, mark_b, _ = text_path(KALAM, "A", M * 0.68, gx, gy)

# wordmark (0.75x) and tagline (~0.4x), left-aligned stack 10px from mark, centered on the mark
WX = M + 10
wd, wb, ww = text_path(KALAM, "Atlas", M * 0.75)
td, tb, tw = text_path(INSTR, "by BeyondStack", M * 0.4)
GAP = 1.5
stack_h = (wb[3] - wb[1]) + GAP + (tb[3] - tb[1])
top = (M - stack_h) / 2
w_base = top - wb[1]
t_base = top + (wb[3] - wb[1]) + GAP - tb[1]
word_d, word_b, _ = text_path(KALAM, "Atlas", M * 0.75, WX - wb[0], w_base)
tag_d, tag_b, _ = text_path(INSTR, "by BeyondStack", M * 0.4, WX - tb[0], t_base)
# "by " muted, "BeyondStack" may be text-2: split tagline
by_d, by_b, by_w = text_path(INSTR, "by ", M * 0.4, WX - tb[0], t_base)
bs_d, bs_b, _ = text_path(INSTR, "BeyondStack", M * 0.4, WX - tb[0] + by_w, t_base)

min_y = min(0, word_b[1], tag_b[1]) - 0.5
max_y = max(M, word_b[3], tag_b[3]) + 0.5
LW = math.ceil(max(word_b[2], tag_b[2]) + 1)

THEMES = {
    "dark": dict(box="#0A0A0A", border="#262626", word="#FAFAFA", muted="#71717A", text2="#A1A1AA",
                 stops=["#A5F3FC", "#C4B5FD", "#F9A8D4", "#FDE68A", "#A5F3FC"]),
    "light": dict(box="#FAFAFA", border="#E4E4E7", word="#090909", muted="#71717A", text2="#52525B",
                  stops=["#0891B2", "#7C3AED", "#DB2777", "#D97706", "#0891B2"]),
}

# Like the CSS reference (background-size 200% on the letter box): one full cycle spans twice the
# letter width, so at rest the letter shows the first half (cyan -> lavender -> pink).
LX0, LW_ = mark_b[0], mark_b[2] - mark_b[0]
PERIOD = 2 * LW_

def grad(t, gid="atlas-holo"):
    stops = "".join(f'<stop offset="{i/4:.2f}" stop-color="{c}"/>' for i, c in enumerate(t["stops"]))
    # 115deg CSS angle == 25deg below the horizontal
    return (f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="{LX0:.2f}" y1="0" x2="{LX0+PERIOD:.2f}" y2="0" '
            f'spreadMethod="repeat" gradientTransform="rotate(25 {M/2} {M/2})">{stops}</linearGradient>')

def mark_svg(t, border=True):
    b = f' stroke="{t["border"]}" stroke-width="1"' if border else ""
    return (f'<rect x="0.5" y="0.5" width="{M-1}" height="{M-1}" rx="{R-0.5}" fill="{t["box"]}"{b}/>'
            f'<path d="{mark_d}" fill="url(#atlas-holo)"/>')

def write(path, svg):
    with open(os.path.join(ROOT, path), "w") as f:
        f.write(svg + "\n")

for name, t in THEMES.items():
    write(f"public/brand/atlas-mark-{name}.svg",
          f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {M:g} {M:g}" role="img" aria-label="Atlas">'
          f'<defs>{grad(t)}</defs>{mark_svg(t)}</svg>')
    write(f"public/brand/atlas-logo-{name}.svg",
          f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {min_y:.2f} {LW} {max_y-min_y:.2f}" role="img" '
          f'aria-label="Atlas by BeyondStack"><defs>{grad(t)}</defs>{mark_svg(t)}'
          f'<path d="{word_d}" fill="{t["word"]}"/><path d="{by_d}" fill="{t["muted"]}"/>'
          f'<path d="{bs_d}" fill="{t["text2"]}"/></svg>')

# favicon: dark mark; small sizes drop the border (spec: 16px minimum, no border)
write("public/favicon.svg",
      f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {M:g} {M:g}"><defs>{grad(THEMES["dark"])}</defs>'
      f'{mark_svg(THEMES["dark"], border=False)}</svg>')

geometry = {
    "size": M, "radius": R, "markPath": mark_d, "wordmarkPath": word_d, "byPath": by_d,
    "beyondStackPath": bs_d, "holo": {"x1": round(LX0, 2), "period": round(PERIOD, 2)}, "lockupViewBox": [0, round(min_y, 2), LW, round(max_y - min_y, 2)],
    "holoStops": {k: v["stops"] for k, v in THEMES.items()},
}
with open(os.path.join(ROOT, "src/components/brand/logo-geometry.ts"), "w") as f:
    f.write("// Generated by scripts/brand/build_logo.py — do not edit by hand.\n")
    f.write("// Kalam (OFL) and Instrument Sans (OFL) glyphs converted to outlines.\n")
    f.write(f"export const LOGO = {json.dumps(geometry, indent=2)} as const;\n")
print("ok", LW, round(max_y - min_y, 2))
