"""Arrows and directions: filled arrows with a visible thickness, line arrows as bold glyphs."""
import math

from kit import arc, arrow_shape, band, body, circle, glyph, item, line, poly, quad, rpoly

CAT = 'arrows'


def head(x, y, ang, size, mat, w):
    """An open arrow head (two strokes) at (x, y) pointing at angle ang (degrees)."""
    a = math.radians(ang); pts = []
    for d in (150, -150):
        b = a + math.radians(d); pts.append((x + size * math.cos(b), y + size * math.sin(b)))
    return glyph(line(pts[0], (x, y), pts[1]), mat, w)


def big(rot, name, keys, mat='p', **col):
    shape = arrow_shape(12, 64, 118, 64, 34, 84, 46, 6).rot(rot)
    item(name, CAT, keys, [body(shape, mat, form='plate')], **col)


big(0, 'arrow-right', 'next, forward, go, continue, direction, right', p='blue')
big(180, 'arrow-left', 'back, previous, return, direction, left', p='blue')
big(-90, 'arrow-up', 'up, increase, top, rise, direction, upload', p='green')
big(90, 'arrow-down', 'down, decrease, below, download, link below, direction', p='red')
big(-45, 'arrow-up-right', 'growth, external link, up right, rise, diagonal, out', p='teal')

item('curved-arrow', CAT, 'turn, redirect, point, look here, swoosh, curve', [
    *glyph(arc(70, 100, 52, 200, 285), 'p', 13), *head(84.5, 49, 4, 22, 'p', 13),
], p='orange')

item('trend-up', CAT, 'growth, increase, rising, profit, success, stonks', [
    *glyph(line((12, 100), (44, 66), (64, 82), (108, 34)), 'p', 13), *head(110, 32, -47, 26, 'p', 13),
], p='green')

item('trend-down', CAT, 'decline, decrease, falling, loss, drop, crash', [
    *glyph(line((12, 30), (44, 64), (64, 48), (108, 96)), 'p', 13), *head(110, 98, 47, 26, 'p', 13),
], p='red')

item('refresh', CAT, 'reload, repeat, update, sync, cycle, again', [
    *glyph(arc(64, 64, 42, 200, 340), 'p', 13), *head(101.3, 47, 70, 20, 'p', 13),
    *glyph(arc(64, 64, 42, 20, 160), 'p', 13), *head(26.7, 81, 250, 20, 'p', 13),
], p='teal')

item('swap', CAT, 'exchange, switch, trade, convert, back and forth, transfer', [
    *glyph(line((18, 44), (104, 44)), 'p', 13), *head(108, 44, 0, 22, 'p', 13),
    *glyph(line((110, 86), (24, 86)), 's', 13), *head(20, 86, 180, 22, 's', 13),
], p='blue', s='orange')

item('undo', CAT, 'back, revert, return, previous, reply, go back', [
    *glyph(quad(30, 52, 104, 40, 96, 104), 'p', 13), *head(28, 52, 180, 24, 'p', 13),
], p='slate')

item('arrow-circle', CAT, 'next, go, play, continue, forward, button', [
    body(circle(64, 64, 56), 'p'), *glyph(line((38, 64), (88, 64)), 'w', 12), *head(90, 64, 0, 20, 'w', 12),
], p='blue')

item('chevrons', CAT, 'fast forward, next, skip, more, swipe, go', [
    *glyph(line((26, 30), (58, 64), (26, 98)), 'p', 15), *glyph(line((68, 30), (100, 64), (68, 98)), 'p', 15),
], p='orange')

item('double-arrow', CAT, 'both ways, resize, expand, width, compare, left right', [
    body(rpoly([(4, 64), (38, 30), (38, 50), (90, 50), (90, 30), (124, 64), (90, 98), (90, 78), (38, 78), (38, 98)], 5), 'p', form='plate'),
], p='purple')
