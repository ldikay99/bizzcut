"""Food and drink."""
import math

from kit import (P, Path, arc, blob, body, capsule, circle, ellipse, fill, item, line, poly, quad, rect, ring, rpoly, rrect, sector,
                 stroke)

CAT = 'food'


def cup_path(x0, y0, x1, y1, taper=8, r=14):
    return rpoly([(x0, y0), (x1, y0), (x1 - taper, y1), (x0 + taper, y1)], [3, 3, r, r])


def steam(xs, y0, mat='w'):
    return [stroke(Path([('M', x, y0), ('C', x - 8, y0 - 8, x + 8, y0 - 14, x, y0 - 24)]), mat, 5, o=0.85) for x in xs]


item('coffee', CAT, 'cafe, morning, latte, espresso, break, energy', [
    *steam((50, 66, 82), 30, '#AEB7C6'),
    stroke(arc(100, 70, 15, -80, 80), 'p', 9),
    body(cup_path(22, 40, 104, 112), 'p', form='cyl'), fill(ellipse(63, 42, 41, 7), 's'),
    body(ellipse(62, 116, 52, 8), 'p-12', form='flat'),
], p='white', s='brown')

item('tea', CAT, 'cup of tea, drink, calm, herbal, break, relax', [
    stroke(arc(96, 74, 13, -80, 80), 'p', 8),
    body(rpoly([(20, 46), (104, 46), (96, 96), (82, 112), (42, 112), (28, 96)], [3, 3, 12, 16, 16, 12]), 'p', form='cyl'),
    fill(ellipse(62, 48, 41, 6), 's'),
    stroke(line((70, 46), (82, 14)), 'k', 2.2, o=0.6), body(rrect(76, 10, 14, 16, 2).rot(18, 83, 18), 'a', form='flat'),
], p='teal', s='#C88A3C', a='yellow')

item('water-glass', CAT, 'water, drink, hydrate, glass, fresh, healthy', [
    fill(rpoly([(24, 10), (104, 10), (94, 118), (34, 118)], [3, 3, 10, 10]), '#DDEEFF', o=0.6),
    body(rpoly([(28, 48), (100, 48), (94, 118), (34, 118)], [2, 2, 10, 10]), 'p', form='cyl'),
    fill(ellipse(64, 49, 36, 5), 'p+30'), stroke(rpoly([(24, 10), (104, 10), (94, 118), (34, 118)], [3, 3, 10, 10]), 'w', 3, o=0.8),
], p='sky')

item('juice', CAT, 'orange juice, drink, fresh, vitamin, smoothie, breakfast', [
    stroke(line((70, 4), (82, 4), (74, 40)), 's', 6),
    body(rpoly([(26, 34), (102, 34), (94, 120), (34, 120)], [3, 3, 10, 10]), 'p', form='cyl'),
    body(circle(32, 32, 16), 'a', clip=rect(-10, -10, 150, 150)), fill(ring(32, 32, 12, 2.5), 'a+40'),
], p='orange', s='pink', a='lime')

item('pizza', CAT, 'pizza slice, food, italian, dinner, takeaway, party', [
    body(rpoly([(64, 122), (6, 30), (122, 30)], [8, 14, 14]), 'p', form='plate', depth=0),
    body(rrect(2, 16, 124, 22, 11), 'a', form='cyl'),
    *[body(circle(x, y, r), 's') for x, y, r in ((44, 54, 10), (80, 56, 10), (62, 84, 9))],
    fill(circle(90, 44, 3) + circle(54, 70, 3) + circle(68, 102, 2.5), 'k', o=0.35),
], p='yellow', s='red', a='tan')

item('burger', CAT, 'hamburger, fast food, lunch, dinner, meal, food', [
    body(Path([('M', 14, 54), ('C', 14, 24, 40, 10, 64, 10), ('C', 88, 10, 114, 24, 114, 54), ('Z',)]), 'p'),
    fill(P(*[ellipse(x, y, 3, 1.8).rot(r, x, y) for x, y, r in ((40, 28, -20), (60, 22, 10), (82, 30, 30), (52, 40, -10), (74, 42, 15))]), '#FFF1D6'),
    body(rpoly([(8, 60), (120, 60), (112, 72), (100, 64), (88, 74), (76, 64), (64, 74), (52, 64), (40, 74), (28, 64), (16, 72)], 3), 's', form='flat'),
    body(rrect(10, 66, 108, 16, 8), 'a', form='cyl'),
    body(Path([('M', 14, 88), ('L', 114, 88), ('C', 114, 106, 100, 116, 64, 116), ('C', 28, 116, 14, 106, 14, 88), ('Z',)]), 'p'),
], p='tan', s='green', a='brown')

item('fries', CAT, 'french fries, fast food, snack, chips, side, takeaway', [
    *[body(rrect(x, y, 13, 80, 4).rot(r, x + 6, y + 40), 's', form='cyl', shine=False) for x, y, r in ((30, 12, -10), (46, 4, -4), (62, 8, 2), (78, 2, 8), (90, 16, 14))],
    body(rpoly([(16, 56), (112, 56), (100, 122), (28, 122)], [6, 6, 10, 10]), 'p', form='plate'),
    fill(circle(64, 88, 13), 'w', o=0.85),
], p='red', s='yellow')

item('donut', CAT, 'doughnut, sweet, treat, dessert, snack, sugar', [
    body(circle(64, 68, 54) + circle(64, 64, 16), 'a'),
    body(blob([(64, 18), (96, 24), (112, 50), (108, 82), (90, 104), (64, 104), (36, 104), (18, 82), (16, 50), (32, 24)], 1.0) + circle(64, 64, 20), 'p'),
    *[fill(rrect(x, y, 3.5, 10, 1.7).rot(r, x, y), c) for x, y, r, c in ((40, 36, 30, '#3B8CFF'), (88, 34, -20, '#FFD54A'), (98, 70, 50, '#35C36B'), (36, 82, -40, '#FFD54A'), (66, 30, 80, '#35C36B'), (80, 90, 10, '#3B8CFF'), (30, 58, 80, 'w'))],
], p='pink', a='tan')

item('cake', CAT, 'birthday cake, celebrate, dessert, anniversary, party, sweet', [
    body(rrect(14, 56, 100, 60, 12), 'p', form='plate'),
    body(Path([('M', 14, 68), ('C', 14, 58, 20, 54, 30, 54), ('L', 98, 54), ('C', 108, 54, 114, 58, 114, 68), ('C', 104, 80, 98, 66, 88, 76), ('C', 78, 84, 72, 70, 62, 78),
               ('C', 52, 86, 46, 70, 36, 78), ('C', 26, 84, 22, 72, 14, 78), ('Z',)]), 's', form='flat'),
    fill(rect(14, 92, 100, 6), 'p-18', clip=rrect(14, 56, 100, 60, 12)),
    *[s for x in (44, 64, 84) for s in (body(rrect(x - 4, 26, 8, 30, 3), 'a', form='cyl', shine=False), body(Path([('M', x, 8), ('C', x + 7, 16, x + 6, 24, x, 24), ('C', x - 6, 24, x - 7, 16, x, 8), ('Z',)]), '#FFB13D', shine=False))],
], p='brown', s='#FFE7EF', a='sky')

item('cupcake', CAT, 'muffin, sweet, dessert, bakery, treat, birthday', [
    body(rpoly([(24, 70), (104, 70), (94, 120), (34, 120)], [4, 4, 8, 8]), 'a', form='cyl'),
    *[stroke(line((x, 74), (x + (x - 64) * 0.12, 116)), 'a-20', 3) for x in (40, 52, 64, 76, 88)],
    body(blob([(64, 14), (86, 26), (106, 50), (112, 72), (64, 78), (16, 72), (22, 50), (42, 26)], 1.0), 'p'),
    body(circle(64, 14, 9), 's'),
], p='pink', s='red', a='sky')

item('ice-cream', CAT, 'dessert, summer, sweet, cone, treat, gelato', [
    body(rpoly([(28, 62), (100, 62), (64, 124)], [6, 6, 6]), 'a', form='plate', depth=0),
    stroke(line((40, 70), (72, 106)) + line((60, 66), (84, 92)) + line((88, 70), (56, 106)) + line((68, 66), (44, 92)), 'a-25', 3, clip=rpoly([(28, 62), (100, 62), (64, 124)], 6)),
    body(circle(64, 40, 32), 'p'), body(rrect(26, 52, 76, 18, 9), 'p', form='flat'),
], p='pink', a='tan')

item('apple', CAT, 'fruit, healthy, school, nutrition, fresh, snack', [
    body(Path([('M', 64, 34), ('C', 80, 24, 114, 26, 114, 64), ('C', 114, 98, 92, 122, 76, 120), ('C', 70, 119, 68, 116, 64, 116),
               ('C', 60, 116, 58, 119, 52, 120), ('C', 36, 122, 14, 98, 14, 64), ('C', 14, 26, 48, 24, 64, 34), ('Z',)]), 'p'),
    stroke(quad(64, 34, 62, 20, 70, 8), 'a', 6), body(Path([('M', 70, 22), ('C', 76, 8, 94, 4, 104, 10), ('C', 96, 22, 82, 26, 70, 22), ('Z',)]), 's', shine=False),
], p='red', s='green', a='brown')

item('banana', CAT, 'fruit, snack, energy, healthy, yellow, potassium', [
    body(Path([('M', 24, 26), ('C', 20, 70, 50, 108, 104, 104), ('C', 116, 102, 118, 92, 106, 90), ('C', 66, 90, 42, 66, 38, 26), ('C', 37, 18, 25, 18, 24, 26), ('Z',)]), 'p'),
    body(rrect(24, 10, 12, 16, 4), 'a', form='flat'),
], p='yellow', a='brown')

item('avocado', CAT, 'healthy, fruit, guacamole, keto, vegan, fresh', [
    body(Path([('M', 64, 6), ('C', 84, 6, 92, 30, 98, 50), ('C', 106, 76, 110, 120, 64, 122), ('C', 18, 120, 22, 76, 30, 50), ('C', 36, 30, 44, 6, 64, 6), ('Z',)]), 'p-35'),
    body(Path([('M', 64, 14), ('C', 78, 14, 84, 34, 90, 52), ('C', 96, 74, 100, 112, 64, 114), ('C', 28, 112, 32, 74, 38, 52), ('C', 44, 34, 50, 14, 64, 14), ('Z',)]), 's', shine=False),
    body(circle(64, 82, 20), 'a'),
], p='green', s='#D7EB8A', a='brown')

item('salad', CAT, 'healthy, bowl, vegan, lunch, diet, greens', [
    body(blob([(20, 56), (34, 30), (52, 40), (64, 22), (80, 38), (98, 28), (108, 56)], 1.0), 's', shine=False),
    body(circle(46, 50, 9), 'a', shine=False), body(circle(82, 48, 8), 'a', shine=False), body(circle(64, 44, 6), '#FFC83D', shine=False),
    body(Path([('M', 8, 58), ('L', 120, 58), ('C', 118, 92, 96, 116, 64, 116), ('C', 32, 116, 10, 92, 8, 58), ('Z',)]), 'p'),
], p='white', s='green', a='red')

item('croissant', CAT, 'bakery, breakfast, pastry, french, morning, bread', [
    body(blob([(10, 76), (24, 52), (44, 36), (64, 30), (84, 36), (104, 52), (118, 76), (104, 84), (84, 70), (64, 66), (44, 70), (24, 84)], 1.0), 'p'),
    *[stroke(quad(x, 40 + abs(x - 64) * 0.5, x + 6, 56 + abs(x - 64) * 0.3, x, 72 + abs(x - 64) * 0.1), 'p-25', 3.5) for x in (40, 56, 72, 88)],
], p='gold')

item('egg', CAT, 'breakfast, fried egg, protein, cooking, morning, brunch', [
    body(blob([(26, 30), (64, 14), (104, 26), (118, 64), (100, 104), (64, 116), (22, 104), (10, 66)], 1.0), 'p'),
    body(circle(62, 64, 26), 's'),
], p='white', s='#FFB52E')

item('cookie', CAT, 'biscuit, snack, sweet, treat, bakery, chocolate chip', [
    body(blob([(64, 8), (100, 18), (120, 54), (112, 96), (78, 120), (36, 116), (10, 84), (14, 34)], 1.0), 'p'),
    fill(P(*[ellipse(x, y, 7, 5.5).rot(r, x, y) for x, y, r in ((44, 38, 20), (80, 34, -20), (66, 62, 10), (36, 74, -30), (88, 76, 40), (60, 96, 0), (96, 56, 0))]), 's'),
], p='tan', s='brown')
