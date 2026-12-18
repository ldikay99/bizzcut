"""Stars, sparkles, fire, checks, crosses and signs."""
import math

from kit import (P, arc, band, body, capsule, circle, curve, fill, flame, glyph, item, line, poly, quad, rect, ring, rpoly, rrect,
                 sparkle, star, stroke)

CAT = 'symbols'


def bang(cx, top, h, mat, w):
    """An exclamation mark: a bar and a dot."""
    return [*glyph(line((cx, top), (cx, top + h * 0.62)), mat, w), body(circle(cx, top + h * 0.92, w * 0.62), mat, shine=False)]


def qmark(cx, top, h, mat, w):
    k = h / 100
    pts = [(-24, -20), (-14, -40), (6, -46), (24, -34), (24, -14), (6, 0), (0, 14)]
    path = curve([(cx + x * k, top + (y + 46) * k) for x, y in pts], 1.0)
    return [*glyph(path, mat, w), body(circle(cx, top + h * 0.9, w * 0.62), mat, shine=False)]


item('star', CAT, 'favourite, rating, best, top, gold star, excellent', [body(star(64, 68, 58, 26, 5, rr=6), 'p')], p='gold')

item('glowing-star', CAT, 'shine, bright, special, magic, highlight, superstar', [
    body(star(64, 68, 46, 21, 5, rr=5), 'p'),
    *[stroke(line((64 + 52 * math.cos(math.radians(a)), 68 + 52 * math.sin(math.radians(a))),
                  (64 + 61 * math.cos(math.radians(a)), 68 + 61 * math.sin(math.radians(a)))), 's', 5) for a in (-54, -126, 18, 162, 90)],
], p='gold', s='orange')

item('sparkles', CAT, 'magic, new, shiny, clean, special, ai, glitter', [
    sparkle(52, 70, 40, 'p'), sparkle(98, 30, 22, 'p'), sparkle(100, 98, 14, 'p'),
], p='gold')

item('sparkle', CAT, 'twinkle, shine, magic, star, glint, highlight', [sparkle(64, 64, 56, 'p')], p='gold')

item('fire', CAT, 'hot, lit, trending, flame, burning, popular', [
    body(flame(64, 6, 92, 116), 's', light=(0.45, 0.45)),
    body(flame(66, 46, 50, 74), 'p', light=(0.45, 0.5), shine=False),
], p='yellow', s='#FF6A2B')

item('lightning', CAT, 'fast, power, energy, electric, quick, flash', [
    body(rpoly([(76, 4), (26, 72), (60, 72), (48, 124), (102, 50), (68, 50), (82, 4)], 4), 'p', light=(0.4, 0.3)),
], p='yellow')

item('boom', CAT, 'explosion, bang, impact, pow, crash, burst', [
    body(star(64, 64, 60, 38, 12, rot=-80, rr=3), 's', light=(0.45, 0.4), shine=False),
    body(star(64, 64, 38, 22, 10, rot=-70, rr=2), 'p', shine=False),
], p='yellow', s='#FF5A36')

item('check', CAT, 'done, yes, correct, ok, approved, tick, complete', [body(band([(18, 66), (48, 96), (110, 30)], 22), 'p', form='plate')], p='green')

item('check-circle', CAT, 'done, verified, success, correct, approved, complete', [
    body(circle(64, 64, 56), 'p'), *glyph(line((38, 66), (56, 84), (90, 46)), 'w', 12),
], p='green')

item('check-box', CAT, 'done, task, todo, completed, list, checked', [
    body(rrect(12, 12, 104, 104, 24), 'p', form='plate'), *glyph(line((36, 64), (56, 84), (94, 42)), 'w', 13),
], p='green')

X_PTS = [(-11, -58), (11, -58), (11, -11), (58, -11), (58, 11), (11, 11), (11, 58), (-11, 58), (-11, 11), (-58, 11), (-58, -11), (-11, -11)]
item('cross', CAT, 'no, wrong, error, cancel, delete, incorrect, x', [body(rpoly([(64 + x, 64 + y) for x, y in X_PTS], 5).rot(45), 'p', form='plate')], p='red')

item('cross-circle', CAT, 'error, wrong, failed, cancel, denied, close', [
    body(circle(64, 64, 56), 'p'), *glyph(line((44, 44), (84, 84)), 'w', 12), *glyph(line((84, 44), (44, 84)), 'w', 12),
], p='red')

item('warning', CAT, 'caution, alert, attention, danger, careful, important', [
    body(rpoly([(64, 8), (122, 112), (6, 112)], 14), 'p', form='plate'), *bang(64, 40, 64, 'k', 12),
], p='yellow')

item('info', CAT, 'information, about, help, details, note, tip', [
    body(circle(64, 64, 56), 'p'), *glyph(line((64, 56), (64, 92)), 'w', 13), body(circle(64, 36, 8.5), 'w', shine=False),
], p='blue')

item('question', CAT, 'ask, faq, help, unknown, why, doubt, what', [*qmark(64, 8, 112, 'p', 18)], p='purple')

item('exclamation', CAT, 'important, alert, attention, wow, note, must', [*bang(64, 10, 108, 'p', 20)], p='red')

item('plus', CAT, 'add, more, new, positive, extra, increase', [*glyph(line((64, 22), (64, 106)), 'p', 24), *glyph(line((22, 64), (106, 64)), 'p', 24)], p='green')

item('minus', CAT, 'remove, less, subtract, negative, decrease, reduce', [*glyph(line((22, 64), (106, 64)), 'p', 24)], p='red')

item('no-entry', CAT, 'stop, forbidden, blocked, not allowed, restricted, closed', [
    body(circle(64, 64, 56), 'p'), body(rrect(28, 54, 72, 20, 6), 'w', form='plate', depth=2),
], p='red')

item('prohibited', CAT, 'not allowed, ban, forbidden, avoid, never, no', [
    body(ring(64, 64, 56, 13), 'p', shine=False), body(capsule(31, 97, 97, 31, 6.5).rot(0), 'p', shine=False),
], p='red')

item('hundred', CAT, '100, perfect, score, full marks, keep it real, top', [
    *glyph(line((14, 34), (24, 28), (24, 84)), 'p', 10),
    *glyph(circle(54, 56, 17).scale(1, 1.6, 54, 56).scale(1, 0.9, 54, 56), 'p', 10),
    *glyph(circle(96, 56, 17).scale(1, 1.6, 96, 56).scale(1, 0.9, 96, 56), 'p', 10),
    *glyph(quad(14, 102, 64, 94, 112, 100), 'p', 8), *glyph(quad(22, 116, 64, 108, 104, 114), 'p', 7),
], p='red')

item('new-badge', CAT, 'new, launch, fresh, latest, just added, label', [
    body(star(64, 64, 60, 50, 16, rr=4), 'p'),
    *glyph(line((28, 78), (28, 50), (44, 78), (44, 50)), 'w', 6.5),
    *glyph(line((68, 50), (56, 50), (56, 78), (68, 78)), 'w', 6.5), *glyph(line((56, 64), (66, 64)), 'w', 6.5),
    *glyph(line((76, 50), (82, 78), (88, 60), (94, 78), (100, 50)), 'w', 6.5),
], p='red')

item('crown', CAT, 'king, queen, best, winner, premium, vip, royal', [
    body(rpoly([(14, 38), (40, 64), (64, 26), (88, 64), (114, 38), (104, 100), (24, 100)], 6), 'p', form='plate'),
    body(rrect(24, 92, 80, 18, 6), 'p-12', form='plate', depth=3),
    body(circle(14, 36, 8), 'p', shine=False), body(circle(64, 22, 8), 'p', shine=False), body(circle(114, 36, 8), 'p', shine=False),
    body(circle(64, 74, 8), 's'), body(circle(40, 80, 5.5), 'a'), body(circle(88, 80, 5.5), 'a'),
], p='gold', s='red', a='blue')

