#!/usr/bin/env python3
"""Re-sets the "ATLAS" wordmark of the official logo kit in Recursive Casual.

Reads every lockup in public/brand/kit (atlas-logo-*.svg and atlas-og-image.svg), finds the wordmark
path (the first path after the eye group), and replaces only its outline with "ATLAS" in Recursive
(CASL=1 casual, MONO=0 sans, wght=WEIGHT), fitted to the original wordmark's bounding box so the
"— BY BEYONDSTACK —" line stays aligned. Fill (gradient or solid), eye mark and tagline are untouched.
Writes the results to public/brand/ (kit originals are never modified).

Requires: fontTools + brotli. Usage: python3 scripts/brand/casual_wordmark.py
"""
import glob, os, re
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
KIT = os.path.join(ROOT, "public/brand/kit")
OUT = os.path.join(ROOT, "public/brand")
WORD = "ATLAS"
WEIGHT = 700

vf = TTFont(os.path.join(ROOT, "scripts/brand/Recursive-VF.woff2"))
font = instantiateVariableFont(vf, {"MONO": 0, "CASL": 1, "wght": WEIGHT, "slnt": 0, "CRSV": 0.5})
gs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]


def glyph_bounds(name):
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    return bp.bounds


def wordmark(box):
    """Outline WORD to fill box=(x0,y0,x1,y1) in SVG coordinates (y down)."""
    x0, y0, x1, y1 = box
    names = [cmap[ord(c)] for c in WORD]
    # Cap-height span in font units (y up) across the letters.
    bnds = [glyph_bounds(n) for n in names]
    top = max(b[3] for b in bnds)
    bottom = min(b[1] for b in bnds)
    scale = (y1 - y0) / (top - bottom)
    # Ink widths/advances at that scale; distribute remaining space as tracking.
    ink_first_lsb = bnds[0][0]
    advances = [hmtx[n][0] for n in names]
    natural = sum(advances[:-1]) * scale + (bnds[-1][2]) * scale - ink_first_lsb * scale
    if natural > (x1 - x0):  # too wide: shrink to fit width, center vertically
        f = (x1 - x0) / natural
        scale *= f
        natural = x1 - x0
    tracking = ((x1 - x0) - natural) / (len(names) - 1)
    height = (top - bottom) * scale
    baseline = y0 + ((y1 - y0) - height) / 2 + top * scale
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    x = x0 - ink_first_lsb * scale
    for n, adv in zip(names, advances):
        gs[n].draw(TransformPen(pen, (scale, 0, 0, -scale, x, baseline)))
        x += adv * scale + tracking
    return pen.getCommands()


def path_bbox(d):
    bp = BoundsPen(None)
    parse_path(d, bp)
    return bp.bounds


files = sorted(glob.glob(os.path.join(KIT, "atlas-logo-*.svg"))) + [os.path.join(KIT, "atlas-og-image.svg")]
for f in files:
    s = open(f).read()
    body_start = s.index("</defs>")
    # The eye mark is the first <g …>…</g> block (with a nested stroke group); the wordmark is the first
    # <path> that follows the eye's closing tags.
    eye_end = s.index('r="2.8"', body_start)  # the eye's signal dot, last element of the mark
    m = re.compile(r'<path d="([^"]+)"(\s+fill="[^"]+")').search(s, eye_end)
    if not m:
        raise SystemExit(f"wordmark not found in {f}")
    d_old = m.group(1)
    # Wordmarks may sit inside a transformed group in some files; bounds are in the path's own space,
    # and the new outline is written into the same space, so the transform still applies.
    d_new = wordmark(path_bbox(d_old))
    s2 = s[: m.start(1)] + d_new + s[m.end(1):]
    name = os.path.basename(f)
    open(os.path.join(OUT, name), "w").write(s2)
    print(f"{name}: wordmark box {tuple(round(v, 1) for v in path_bbox(d_old))}")
