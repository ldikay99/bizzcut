"""Hearts and love: one heart shape (kit.heart) in poses, with sparkles, arrows, ribbons and pulses."""
import math

from kit import P, arrow_shape, blob, body, capsule, circle, fill, heart, item, line, poly, quad, rpoly, rrect, star, stroke

CAT = 'hearts'


def sparkle(cx, cy, r, mat='w', o=1.0):
    """A four-point twinkle."""
    return fill(star(cx, cy, r, r * 0.3, 4, rr=r * 0.08), mat, o=o)


def H(cx=64, cy=66, w=104, h=94, mat='p', rot=0, **kw):
    return body(heart(cx, cy, w, h).rot(rot, cx, cy), mat, **kw)


item('heart', CAT, 'love, like, favourite, care, romance, red heart', [H()], p='red')
item('pink-heart', CAT, 'love, cute, sweet, soft, care, pink', [H()], p='pink')
item('purple-heart', CAT, 'love, support, care, kindness, purple', [H()], p='purple')
item('blue-heart', CAT, 'love, trust, loyalty, calm, blue', [H()], p='blue')
item('green-heart', CAT, 'love, nature, health, eco, green', [H()], p='green')

item('broken-heart', CAT, 'heartbreak, breakup, sad, hurt, loss, split', [
    body(heart(60, 66, 104, 94).rot(-8, 60, 66), 'p', clip=poly([(-10, -10), (66, -10), (56, 30), (70, 54), (54, 80), (64, 140), (-10, 140)])),
    body(heart(68, 66, 104, 94).rot(8, 68, 66), 'p', clip=poly([(74, -10), (140, -10), (140, 140), (72, 140), (62, 80), (78, 54), (64, 30)])),
], p='red')

item('sparkling-heart', CAT, 'love, special, magic, shine, adore, sparkle', [
    H(60, 70, 92, 84), sparkle(104, 22, 15, 's'), sparkle(20, 24, 10, 's'), sparkle(110, 66, 8, 's'),
], p='pink', s='#FFC83D')

item('heart-arrow', CAT, 'cupid, crush, valentine, in love, romance, struck', [
    fill(arrow_shape(14, 104, 50, 74, 5, 0, 0, 2), 'a'),
    H(64, 62, 92, 84, rot=-6),
    fill(arrow_shape(70, 56, 114, 22, 5, 20, 18, 2.5), 'a'),
    fill(rpoly([(12, 96), (24, 98), (20, 110), (8, 108)], 2), 's'),
], p='red', s='#FFC83D', a='#8B5A3C')

item('two-hearts', CAT, 'love, couple, together, relationship, romance, pair', [
    H(46, 72, 74, 68, rot=-12), H(90, 42, 50, 46, 's', rot=14),
], p='red', s='pink')

item('heart-ribbon', CAT, 'gift, love, present, valentine, special, bow', [
    H(64, 70, 100, 90),
    fill(rrect(58, 18, 12, 98, 2), 's', clip=heart(64, 70, 100, 90)),
    body(rpoly([(64, 30), (40, 14), (34, 34)], 6), 's', shine=False), body(rpoly([(64, 30), (88, 14), (94, 34)], 6), 's', shine=False),
    body(circle(64, 30, 7), 's', shine=False),
], p='red', s='#FFC83D')

item('heart-pulse', CAT, 'heartbeat, health, cardio, alive, ecg, care', [
    H(),
    stroke(line((12, 64), (40, 64), (48, 50), (58, 84), (68, 36), (78, 74), (84, 64), (116, 64)), 'w', 7, clip=heart(64, 66, 104, 94)),
], p='red')

item('heart-check', CAT, 'approved, loved, saved, favourite, liked, done', [
    H(), stroke(line((42, 64), (57, 79), (86, 50)), 'w', 10),
], p='red')

item('heart-plus', CAT, 'add to favourites, like, love more, save, care, health', [
    H(), stroke(line((64, 46), (64, 84)), 'w', 10), stroke(line((45, 65), (83, 65)), 'w', 10),
], p='pink')

item('growing-heart', CAT, 'love, growing, more love, excitement, rising, hearts', [
    H(70, 72, 92, 84), fill(heart(70, 72, 112, 102) + heart(70, 72, 100, 92), 'p', o=0.35), fill(heart(70, 72, 130, 118) + heart(70, 72, 120, 109), 'p', o=0.18),
    H(22, 22, 22, 20, rot=-15),
], p='pink')

item('heart-fire', CAT, 'passion, burning love, hot, desire, intense, flame', [
    body(blob([(64, 4), (78, 26), (98, 30), (104, 58), (92, 86), (64, 96), (36, 86), (24, 58), (30, 32), (48, 28)], 1.0), 's', light=(0.5, 0.4)),
    H(64, 78, 82, 74),
], p='red', s='orange')

