"""Faces and expressions. Our face: a round body, tall oval eyes, rounded features, soft blush; the shading comes from
the style (kit.render)."""
from kit import (P, Part, arc, body, capsule, circle, curve, drop, ellipse, fill, heart, item, line, only, poly, quad, rect, rpoly,
                 rrect, star, stroke)

CAT = 'faces'
TEAR = '#5EC4FF'
BLUSH = '#FF7E8E'
TONGUE = '#FF6680'
CX, CY, R = 64, 64, 56


def face(r=R, cy=CY):
    return body(circle(CX, cy, r), 'p')


def scaled(parts, k, cx=64, cy=64):
    """Parts scaled around (cx, cy) (to make room for a hat, a halo, letters)."""
    out = []
    for p in parts:
        kw = dict(p.kw)
        if 'w' in kw: kw['w'] = kw['w'] * k
        if kw.get('clip') is not None: kw['clip'] = kw['clip'].scale(k, k, cx, cy)
        out.append(Part(p.kind, p.path.scale(k, k, cx, cy), p.mat, **kw))
    return out


def eyes(dy=0, rx=6.2, ry=8.8, dx=0, gap=19):
    return [fill(ellipse(CX - gap + dx, 52 + dy, rx, ry), 'k', glint=True), fill(ellipse(CX + gap + dx, 52 + dy, rx, ry), 'k', glint=True)]


def happy_eyes(dy=0, w=5.5):
    """Closed, smiling eyes (upward arcs)."""
    return [stroke(arc(CX - 19, 57 + dy, 8.5, 200, 340), 'k', w), stroke(arc(CX + 19, 57 + dy, 8.5, 200, 340), 'k', w)]


def shut_eyes(dy=0, w=5):
    """Closed, relaxed eyes (downward lids)."""
    return [stroke(arc(CX - 19, 50 + dy, 8.5, 25, 155), 'k', w), stroke(arc(CX + 19, 50 + dy, 8.5, 25, 155), 'k', w)]


def blush(o=0.42, dy=0):
    return [fill(ellipse(CX - 34, 74 + dy, 8.5, 5.2), BLUSH, o=o), fill(ellipse(CX + 34, 74 + dy, 8.5, 5.2), BLUSH, o=o)]


def smile(w=6.2, y=77, depth=17, half=22):
    return stroke(quad(CX - half, y, CX, y + depth * 1.9, CX + half, y), 'k', w)


def mouth_path(top=73, half=25, depth=22, cx=CX):
    return P(_open(cx, top, half, depth))


def _open(cx, top, half, depth):
    from kit import Path
    return Path([('M', cx - half, top), ('C', cx - half * 0.45, top + 3.2, cx + half * 0.45, top + 3.2, cx + half, top),
                 ('C', cx + half - 1.5, top + depth * 1.28, cx - half + 1.5, top + depth * 1.28, cx - half, top), ('Z',)])


def open_mouth(top=73, half=25, depth=22, teeth=True, tongue=True, cx=CX):
    m = _open(cx, top, half, depth)
    parts = [fill(m, 'k')]
    if teeth: parts.append(fill(rect(cx - half - 2, top - 4, half * 2 + 4, 4 + depth * 0.3), 'w', clip=m))
    if tongue: parts.append(fill(ellipse(cx + 1, top + depth * 1.02, half * 0.58, depth * 0.42), TONGUE, clip=m))
    return parts


def brows(left, right, w=5):
    """Two brows as (x0, y0, x1, y1) lines, slightly curved."""
    out = []
    for x0, y0, x1, y1 in (left, right):
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2 - 2.2
        out.append(stroke(quad(x0, y0, mx, my, x1, y1), 'k', w))
    return out


def dollar(cx, cy, h, mat, w):
    k = h / 20
    pts = [(5.6, -6.6), (0, -9), (-5.6, -6.2), (-3.6, -1.6), (3.8, 1.6), (5.8, 5.6), (0, 9), (-6, 6.6)]
    return [stroke(curve([(cx + x * k, cy + y * k) for x, y in pts], 0.9), mat, w), stroke(line((cx, cy - 12 * k), (cx, cy + 12 * k)), mat, w)]


# ---------- items ----------
item('smile', CAT, 'happy, smiling, glad, friendly, pleased, positive', [face(), *eyes(), smile(), *blush()])

item('grin', CAT, 'happy, big smile, excited, joy, cheerful, great', [face(), *eyes(-2), *open_mouth()])

item('laugh', CAT, 'laughing, lol, funny, hilarious, tears of joy, haha', [
    face(), *happy_eyes(-2, 6), *open_mouth(71, 28, 25),
    body(drop(19, 63, 7.5, 16).rot(-125, 19, 63), TEAR, shine=True), body(drop(109, 63, 7.5, 16).rot(125, 109, 63), TEAR, shine=True),
])

item('wink', CAT, 'winking, playful, flirt, joke, cheeky, kidding', [
    face(), fill(ellipse(45, 52, 6.2, 8.8), 'k', glint=True), stroke(arc(83, 57, 8.5, 200, 340), 'k', 5.5),
    smile(6.2, 78, 15, 22), fill(rpoly([(70, 82), (82, 79), (84, 92), (74, 96)], 5), TONGUE), stroke(quad(68, 85.5, 75, 87.5, 81, 83), '#E04462', 2),
    *blush(0.35),
])

item('heart-eyes', CAT, 'love, adore, crush, in love, amazing, obsessed', [
    face(), body(heart(44, 51, 30, 27).rot(-8, 44, 51), 's'), body(heart(84, 51, 30, 27).rot(8, 84, 51), 's'),
    *open_mouth(76, 21, 17),
], s='red')

item('star-eyes', CAT, 'starstruck, amazed, wow, excited, famous, dazzled', [
    face(), body(star(44, 51, 15, 7, rr=1.6).rot(-8, 44, 51), 's'), body(star(84, 51, 15, 7, rr=1.6).rot(8, 84, 51), 's'),
    *open_mouth(75, 24, 20),
], s='#FF7A21')

item('cool', CAT, 'sunglasses, confident, chill, awesome, boss, relaxed', [
    face(),
    body(P(rpoly([(22, 40), (60, 40), (57, 58), (47, 64), (31, 64), (24, 56)], 6)), 'k', form='plate', depth=2.5),
    body(P(rpoly([(68, 40), (106, 40), (104, 56), (97, 64), (81, 64), (71, 58)], 6)), 'k', form='plate', depth=2.5),
    stroke(line((56, 43), (72, 43)), 'k', 5), stroke(line((22, 42), (12, 38)), 'k', 4.5), stroke(line((106, 42), (116, 38)), 'k', 4.5),
    *only('flat', fill(poly([(30, 44), (37, 44), (28, 58), (25, 52)]), 'w', o=0.35), fill(poly([(76, 44), (83, 44), (74, 58), (71, 52)]), 'w', o=0.35)),
    stroke(quad(48, 86, 70, 94, 86, 79), 'k', 6),
])

item('thinking', CAT, 'hmm, wondering, curious, pondering, considering, question', [
    face(), fill(ellipse(48, 50, 5.6, 8.2), 'k', glint=True), fill(ellipse(84, 48, 5.6, 8.2), 'k', glint=True),
    stroke(quad(36, 34, 46, 28, 56, 33), 'k', 5), stroke(quad(74, 31, 86, 30, 95, 35), 'k', 5),
    stroke(line((54, 85), (78, 81)), 'k', 6),
    body(rrect(26, 92, 34, 26, 12).rot(-12, 43, 105), 'a', form='sphere', light=(0.3, 0.2)),
    body(capsule(48, 98, 66, 80, 5.5), 'a', form='sphere', shine=False),
    stroke(quad(30, 104, 38, 100, 48, 103), 'a-22', 2.6), stroke(quad(31, 111, 40, 108, 50, 111), 'a-22', 2.6),
], a='skin')

item('surprised', CAT, 'shocked, wow, omg, astonished, no way, unexpected', [
    face(), fill(circle(45, 53, 7.2), 'k', glint=True), fill(circle(83, 53, 7.2), 'k', glint=True),
    *brows((33, 36, 53, 31), (75, 31, 95, 36)),
    fill(ellipse(64, 88, 10, 12.5), 'k'), fill(ellipse(64, 93, 6.5, 5), TONGUE, clip=ellipse(64, 88, 10, 12.5)),
])

item('sad', CAT, 'unhappy, down, disappointed, sorry, blue, upset', [
    face(), *eyes(2, 5.8, 8.2), *brows((32, 40, 52, 34), (76, 34, 96, 40)),
    stroke(quad(46, 94, 64, 78, 82, 94), 'k', 6),
])

item('crying', CAT, 'tears, sob, cry, heartbroken, sad, emotional', [
    face(), *shut_eyes(4, 5.2), *brows((32, 38, 52, 32), (76, 32, 96, 38)),
    fill(capsule(40, 62, 38, 112, 5.5), TEAR, o=0.92), fill(capsule(88, 62, 90, 112, 5.5), TEAR, o=0.92),
    *only('volume', fill(capsule(38.5, 66, 37.5, 104, 1.6), 'w', o=0.6), fill(capsule(86.5, 66, 87.5, 104, 1.6), 'w', o=0.6)),
    fill(ellipse(64, 88, 11, 8.5), 'k'), fill(ellipse(64, 92, 7, 4), TONGUE, clip=ellipse(64, 88, 11, 8.5)),
])

item('angry', CAT, 'mad, furious, annoyed, rage, frustrated, grumpy', [
    face(), fill(ellipse(46, 56, 5.6, 7.2), 'k', glint=True), fill(ellipse(82, 56, 5.6, 7.2), 'k', glint=True),
    stroke(line((32, 37), (54, 46)), 'k', 6.5), stroke(line((96, 37), (74, 46)), 'k', 6.5),
    stroke(quad(46, 96, 64, 82, 82, 96), 'k', 6.5),
], p='#FF6B4A')

item('party', CAT, 'celebrate, birthday, party hat, fun, congrats, woohoo', [
    *scaled([face(), *happy_eyes(-2, 6), *open_mouth(73, 24, 20), *blush(0.4)], 0.86, 64, 76),
    body(rpoly([(70, 33), (98, 2), (104, 44)], 4), 's', form='sphere', light=(0.3, 0.35)),
    fill(P(poly([(76, 26), (90, 10), (96, 13), (80, 32)]), poly([(86, 36), (99, 20), (102, 26), (93, 40)])), 'a', clip=rpoly([(70, 33), (98, 2), (104, 44)], 4)),
    body(circle(98, 4, 6), 'a'),
    fill(rrect(10, 22, 7, 4, 1.5).rot(-30, 13, 24), '#3B8CFF'), fill(circle(22, 10, 3), '#35C36B'), fill(rrect(30, 2, 6, 3.5, 1.5).rot(25, 33, 4), '#FF6FA0'),
], s='purple', a='#FFC83D')

item('neutral', CAT, 'meh, blank, expressionless, unimpressed, ok, flat', [face(), *eyes(), stroke(line((46, 86), (82, 86)), 'k', 6.2)])

item('money-eyes', CAT, 'rich, money, profit, greedy, dollar, cash', [
    face(), *dollar(45, 51, 21, 's', 4.4), *dollar(83, 51, 21, 's', 4.4), *open_mouth(76, 23, 18),
], s='#1E9E52')

item('sleepy', CAT, 'tired, sleeping, zzz, bored, exhausted, night', [
    *scaled([face(), *shut_eyes(6, 5), fill(ellipse(64, 88, 7, 8.5), 'k')], 0.9, 56, 72),
    stroke(line((86, 10), (100, 10), (86, 25), (100, 25)), 's', 4.6), stroke(line((106, 32), (115, 32), (106, 42), (115, 42)), 's', 3.6),
], s='#6E7BF2')

item('nervous', CAT, 'sweat, awkward, phew, anxious, relief, oops', [
    face(), *happy_eyes(-1, 5.8),
    *open_mouth(75, 25, 13, tongue=False),
    body(drop(101, 30, 8, 16), TEAR),
])

item('kiss', CAT, 'kissing, love, mwah, affection, sweet, xoxo', [
    face(), *shut_eyes(2, 5),
    stroke(curve([(60, 76), (68, 79), (62, 84), (68, 88), (60, 92)], 1.0), 'k', 5),
    body(heart(94, 86, 22, 20).rot(15, 94, 86), 's'), *blush(0.5),
], s='red')

item('halo', CAT, 'angel, innocent, good, blessed, saint, kind', [
    body(ellipse(64, 15, 30, 9) + ellipse(64, 15, 22, 5), 's', form='sphere', shine=False),
    *scaled([face(), *happy_eyes(0, 5.6), smile(6, 77, 15, 21), *blush(0.4)], 0.86, 64, 78),
], s='#FFE27A')

item('glasses-face', CAT, 'smart, nerd, geek, study, reading, clever', [
    face(), *eyes(1, 5, 7),
    stroke(circle(45, 53, 15), 'k', 4.6), stroke(circle(83, 53, 15), 'k', 4.6), stroke(quad(60, 51, 64, 47, 68, 51), 'k', 4.4),
    *only('volume', fill(circle(45, 53, 13) + circle(45, 53, 13).move(3, 3), 'w', o=0.25), fill(circle(83, 53, 13) + circle(83, 53, 13).move(3, 3), 'w', o=0.25)),
    smile(6, 80, 13, 18),
])

item('in-love', CAT, 'love, hearts, romantic, blushing, sweet, cute', [
    face(), *happy_eyes(0, 5.6), smile(6, 77, 15, 21), *blush(0.6),
    body(heart(20, 22, 20, 18).rot(-18, 20, 22), 's'), body(heart(104, 18, 16, 14).rot(15, 104, 18), 's'), body(heart(110, 52, 12, 11).rot(25, 110, 52), 's'),
], s='red')

item('skeptical', CAT, 'doubt, suspicious, unsure, really, hmm, sceptical', [
    face(), fill(ellipse(46, 54, 5.8, 8), 'k', glint=True), fill(ellipse(82, 52, 5.8, 8.6), 'k', glint=True),
    stroke(line((34, 42), (56, 42)), 'k', 5.5), stroke(quad(70, 34, 82, 24, 95, 32), 'k', 5.5),
    stroke(quad(48, 88, 64, 84, 80, 82), 'k', 6),
])

item('sick', CAT, 'ill, unwell, nausea, flu, fever, bad', [
    face(), *shut_eyes(2, 5), stroke(curve([(44, 88), (52, 84), (60, 89), (68, 84), (76, 89), (84, 85)], 1.0), 'k', 5.5),
], p='#B9D86A')

def puff(cx, cy, rx, ry, n=9, k=0.8, rot=0):
    """A puffy cloud outline (bumps all round)."""
    import math
    from kit import blob
    pts = []
    for i in range(2 * n):
        a = math.radians(rot + 180 * i / n); r = 1 if i % 2 == 0 else k
        pts.append((cx + rx * r * math.cos(a), cy + ry * r * math.sin(a)))
    return blob(pts, 1.25)


item('mind-blown', CAT, 'shocked, explode, amazing, unbelievable, wow, boom', [
    body(star(64, 26, 30, 17, 11, rr=2.5), 's', form='sphere', light=(0.5, 0.35), shine=False),
    *scaled([face(), fill(ellipse(64, 17, 27, 7.5), 'p-34', clip=circle(64, 64, 56)),
             fill(circle(45, 58, 7.5), 'k', glint=True), fill(circle(83, 58, 7.5), 'k', glint=True), fill(ellipse(64, 92, 9.5, 11), 'k')], 0.8, 64, 124),
    body(puff(64, 29, 25, 13, 7, 0.76), 'w', form='sphere', light=(0.4, 0.3)),
], s='#FF8A3D')
