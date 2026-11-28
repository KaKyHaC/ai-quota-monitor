"""Build the shipped status icons and their VS Code manifest entries."""

import json
import math
from pathlib import Path
from xml.etree import ElementTree

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path


ROOT = Path(__file__).resolve().parent.parent
FONT_PATH = "media/quota-icons.woff"
UNITS_PER_PIXEL = 64  # The workbench renders product icons at 16 CSS px.


def rectangle(left, top, right, bottom):
    return [(left, top), (right, top), (right, bottom), (left, bottom)]


def glyph(contours):
    pen = TTGlyphPen(None)
    for contour in contours:
        points = [
            (round(x * UNITS_PER_PIXEL), round((14 - y) * UNITS_PER_PIXEL))
            for x, y in contour
        ]
        pen.moveTo(points[0])
        for point in points[1:]:
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


def bar_contours(step, current):
    left, right, top, bottom = 1, 4, 4, 14
    rail = 0.65
    # The U-shaped track and the fill share an edge without overlapping.
    contours = [[
        (left, top), (left + rail, top), (left + rail, bottom - rail),
        (right - rail, bottom - rail), (right - rail, top), (right, top),
        (right, bottom), (left, bottom),
    ]]
    if step:
        fill_top = bottom - rail - (bottom - rail - top) * step / 8
        contours.append(rectangle(left + rail, fill_top, right - rail, bottom - rail))
    if current:
        contours.append(rectangle(left, 1.5, right, 2.5))
    return contours


def arc(start, end, width):
    steps = math.ceil((end - start) * 32)
    angles = [math.tau * (start + (end - start) * i / steps) for i in range(steps + 1)]

    def point(angle, radius):
        return (8 + radius * math.sin(angle), 8 - radius * math.cos(angle))

    return (
        [point(angle, 6.25) for angle in angles]
        + [point(angle, 6.25 - width) for angle in reversed(angles)]
    )


def icons():
    outer = rectangle(1, 3, 15, 13)
    inner = list(reversed(rectangle(2.25, 4.25, 13.75, 11.75)))
    chevron = [(4, 5.5), (7.5, 8), (4, 10.5), (3.25, 9.5), (5.4, 8), (3.25, 6.5)]
    yield "codex", "Codex terminal", 16, [outer, inner, chevron, rectangle(8, 9.25, 12.5, 10.5)]
    star = [(8, 1), (10.05, 5.95), (15, 8), (10.05, 10.05), (8, 15), (5.95, 10.05), (1, 8), (5.95, 5.95)]
    yield "gemini", "Gemini sparkle", 16, [star]
    yield "bar-elapsed", "Elapsed day", 5, [rectangle(1.75, 12.5, 3.25, 14)]
    yield "bar-missing", "Unavailable day", 5, [rectangle(1, 8, 4, 8.65)]
    for current in (False, True):
        prefix = "bar-current" if current else "bar"
        for step in range(9):
            description = f"{'Current day' if current else 'Day'} progress, step {step} of 8"
            yield f"{prefix}-{step}", description, 5, bar_contours(step, current)
    for step in range(21):
        fraction = step / 20
        contours = []
        if step:
            contours.append(arc(0, fraction, 2))
        if step < 20:
            contours.append(arc(fraction, 1, 0.7))
        yield f"ring-{step}", f"Five-hour quota, {step * 5}% ring", 16, contours
    yield "ring-missing", "Unavailable five-hour quota", 16, [
        arc(i / 8, (i + 0.6) / 8, 1) for i in range(8)
    ]
    yield "shared-models", "Shared model group", 16, [
        [(1, 5), (5, 1), (9, 5), (5, 9)],
        [(7, 11), (11, 7), (15, 11), (11, 15)],
    ]



def svg_glyph(name):
    """Convert the SVG's base path into a monochrome status-bar glyph.

    Gemini's remaining paths are color overlays of the same silhouette.
    """
    root = ElementTree.parse(ROOT / "media" / "brands" / f"{name}.svg").getroot()
    first_path = next(element for element in root.iter() if element.tag.endswith("}path"))
    pen = TTGlyphPen(None)
    quadratic_pen = Cu2QuPen(pen, max_err=1, reverse_direction=True)
    scale = 14 * UNITS_PER_PIXEL / 24
    transformed = TransformPen(quadratic_pen, (scale, 0, 0, -scale, UNITS_PER_PIXEL, 13 * UNITS_PER_PIXEL))
    parse_path(first_path.attrib["d"], transformed)
    return pen.glyph()

def build():
    glyphs = {".notdef": glyph([])}
    metrics = {".notdef": (16 * UNITS_PER_PIXEL, 0)}
    characters = {}
    contributions = {}
    for codepoint, (name, description, width, contours) in enumerate(icons(), start=0xE000):
        glyphs[name] = glyph(contours)
        left = min(x for contour in contours for x, _ in contour)
        metrics[name] = (width * UNITS_PER_PIXEL, round(left * UNITS_PER_PIXEL))
        characters[codepoint] = name
        contributions[f"ai-quota-{name}"] = {
            "description": description,
            "default": {"fontPath": f"./{FONT_PATH}", "fontCharacter": f"\\{codepoint:04X}"},
        }

    for index, name in enumerate(("codex", "gemini", "claude", "openai"), start=0xE02D):
        glyph_name = f"brand-{name}"
        glyphs[glyph_name] = svg_glyph(name)
        metrics[glyph_name] = (16 * UNITS_PER_PIXEL, UNITS_PER_PIXEL)
        characters[index] = glyph_name
        contributions[f"ai-quota-{glyph_name}"] = {
            "description": f"{name.title()} brand icon",
            "default": {"fontPath": f"./{FONT_PATH}", "fontCharacter": f"\\{index:04X}"},
        }

    font = FontBuilder(16 * UNITS_PER_PIXEL, isTTF=True)
    font.setupGlyphOrder(list(glyphs))
    font.setupCharacterMap(characters)
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics(metrics)
    font.setupHorizontalHeader(ascent=14 * UNITS_PER_PIXEL, descent=-2 * UNITS_PER_PIXEL)
    font.setupNameTable({
        "familyName": "AI Quotas Icons",
        "styleName": "Regular",
        "uniqueFontIdentifier": "AIQuotasIcons-Regular",
        "fullName": "AI Quotas Icons",
        "psName": "AIQuotasIcons",
    })
    font.setupOS2(
        sTypoAscender=14 * UNITS_PER_PIXEL, sTypoDescender=-2 * UNITS_PER_PIXEL,
        usWinAscent=14 * UNITS_PER_PIXEL, usWinDescent=2 * UNITS_PER_PIXEL,
    )
    font.setupPost()
    font.font.flavor = "woff"
    font.font.recalcTimestamp = False
    font.font["head"].created = font.font["head"].modified = 3881520000
    font.save(ROOT / FONT_PATH)

    manifest = ROOT / "package.json"
    lines = manifest.read_text(encoding="utf-8").splitlines(keepends=True)
    # Rewrite the generated block while preserving the hand-written manifest formatting.
    start = next(i for i, line in enumerate(lines) if line.startswith('    "icons": {'))
    end = next(i for i in range(start + 1, len(lines)) if lines[i] == "    },\n")
    entries = [f"      {json.dumps(name)}: {json.dumps(definition)}" for name, definition in contributions.items()]
    lines[start + 1:end] = [",\n".join(entries) + "\n"]
    manifest.write_text("".join(lines), encoding="utf-8")


if __name__ == "__main__":
    build()
