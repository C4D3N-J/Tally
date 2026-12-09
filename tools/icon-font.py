"""Builds src/fonts/tally-icons.ttf: category icons that have no emoji, as a small colour font (COLR/CPAL).

Each icon sits on a private-use character (U+E000 up), so it's stored and shown like any emoji: styles.css puts this
font first for those characters only. Run with: pip install fonttools && python3 tools/icon-font.py

Icons are drawn on a 32 x 32 grid (y up), one coloured layer at a time, back to front.
"""
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.colorLib.builder import buildCOLR, buildCPAL

UPM, U, X0, Y0, ADV = 1024, 32, 88, -190, 1200   # one grid step = 32 units; emoji-like width, sitting a little low


def pt(x, y):
    return (round(X0 + x * U), round(Y0 + y * U))


def rect(pen, x0, y0, x1, y1, r=0):
    """A (rounded) rectangle, drawn clockwise as TrueType outlines expect."""
    if not r:
        for i, p in enumerate([(x0, y0), (x0, y1), (x1, y1), (x1, y0)]):
            (pen.moveTo if i == 0 else pen.lineTo)(pt(*p))
        pen.closePath()
        return
    pen.moveTo(pt(x0, y0 + r)); pen.lineTo(pt(x0, y1 - r)); pen.qCurveTo(pt(x0, y1), pt(x0 + r, y1))
    pen.lineTo(pt(x1 - r, y1)); pen.qCurveTo(pt(x1, y1), pt(x1, y1 - r))
    pen.lineTo(pt(x1, y0 + r)); pen.qCurveTo(pt(x1, y0), pt(x1 - r, y0))
    pen.lineTo(pt(x0 + r, y0)); pen.qCurveTo(pt(x0, y0), pt(x0, y0 + r)); pen.closePath()


def base(pen, x0, y0, x1, y1, r):
    """A rectangle rounded only at the bottom."""
    pen.moveTo(pt(x0, y0 + r)); pen.lineTo(pt(x0, y1)); pen.lineTo(pt(x1, y1)); pen.lineTo(pt(x1, y0 + r))
    pen.qCurveTo(pt(x1, y0), pt(x1 - r, y0)); pen.lineTo(pt(x0 + r, y0)); pen.qCurveTo(pt(x0, y0), pt(x0, y0 + r)); pen.closePath()


def poly(pen, *ps):
    """A polygon; give the points clockwise."""
    for i, p in enumerate(ps):
        (pen.moveTo if i == 0 else pen.lineTo)(pt(*p))
    pen.closePath()


PALETTE = ["#a3b1c2", "#f1f5f9", "#7b8a9e", "#334155", "#f97316", "#c2410c", "#14b8a6", "#0d9488", "#1e293b", "#64748b", "#cfd8e3"]
FRAME, INSIDE, RAIL, BED, HEAD, NOZZLE, PRINT, PRINT_DARK, DARK, BASE, SHINE = range(len(PALETTE))

# U+E000: a 3D printer. A boxy frame with a window, the gantry and an orange print head, a teal model half-printed on the bed
PRINTER_3D = [
    (FRAME, lambda p: rect(p, 2, 1, 30, 31, 4)),
    (BASE, lambda p: base(p, 2, 1, 30, 6.5, 4)),                                    # the darker base, with the controls
    (SHINE, lambda p: rect(p, 4, 28.6, 28, 29.6, 0.5)),                             # light along the top
    (INSIDE, lambda p: rect(p, 5, 7, 27, 28, 1.5)),
    (DARK, lambda p: (rect(p, 5.5, 2.5, 10, 5, 1), rect(p, 12, 3.3, 26, 4.2, 0.45))),   # the screen and a slot on the base
    (RAIL, lambda p: rect(p, 5, 21, 27, 23)),                                       # the gantry
    (BED, lambda p: rect(p, 7, 7, 25, 9)),                                          # the build plate
    (PRINT, lambda p: poly(p, (10, 9), (13, 15), (19, 15), (22, 9))),               # the model, printed so far
    (PRINT_DARK, lambda p: (rect(p, 11, 11, 21, 12), rect(p, 12, 13, 20, 13.8))),   # its layer lines
    (NOZZLE, lambda p: poly(p, (14.5, 18), (17.5, 18), (16, 16))),
    (HEAD, lambda p: rect(p, 12.5, 18, 19.5, 25, 1.5)),                             # the print head on the gantry
    (DARK, lambda p: rect(p, 15.3, 25, 16.7, 28)),                                  # filament feeding in from the top
]

ICONS = {0xE000: ("printer3d", PRINTER_3D)}

glyphs, cmap, layers, order = {}, {}, {}, [".notdef", "space"]
empty = TTGlyphPen(None).glyph()
glyphs[".notdef"] = glyphs["space"] = empty
cmap[0x20] = "space"
for cp, (name, parts) in ICONS.items():
    whole = TTGlyphPen(None)   # the plain glyph, for anything that can't draw colour: every layer in one
    layers[name] = []
    for i, (col, draw) in enumerate(parts):
        lp = TTGlyphPen(None); draw(lp); draw(whole)
        ln = f"{name}.{i}"
        glyphs[ln] = lp.glyph(); order.append(ln)
        layers[name].append((ln, col))
    glyphs[name] = whole.glyph(); order.append(name)
    cmap[cp] = name

fb = FontBuilder(UPM, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
# each layer's left side bearing must be its own left edge, or the renderer shifts the layer to make it so
glyf = fb.font["glyf"]
fb.setupHorizontalMetrics({g: (ADV if g not in (".notdef", "space") else 300, getattr(glyf[g], "xMin", 0)) for g in order})
fb.setupHorizontalHeader(ascent=968, descent=-240)
fb.setupNameTable({"familyName": "Tally Icons", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=968, sTypoDescender=-240, usWinAscent=968, usWinDescent=240)
fb.setupPost()
fb.font["COLR"] = buildCOLR(layers)
fb.font["CPAL"] = buildCPAL([[tuple(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)) + (1.0,) for c in PALETTE]])
fb.save("src/fonts/tally-icons.ttf")
print("src/fonts/tally-icons.ttf", len(ICONS), "icon(s)")
