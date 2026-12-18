"""Money and shopping."""
from kit import (P, arc, blob, body, capsule, circle, curve, ellipse, fill, glyph, item, line, poly, quad, rect, ring, rpoly, rrect,
                 sparkle, star, stroke)

CAT = 'money'


def dollar(cx, cy, h, mat, w, g=True):
    k = h / 20
    pts = [(5.6, -6.6), (0, -9), (-5.6, -6.2), (-3.6, -1.6), (3.8, 1.6), (5.8, 5.6), (0, 9), (-6, 6.6)]
    s1 = curve([(cx + x * k, cy + y * k) for x, y in pts], 0.9); s2 = line((cx, cy - 12 * k), (cx, cy + 12 * k))
    if g: return [*glyph(s1, mat, w), *glyph(s2, mat, w)]
    return [stroke(s1, mat, w), stroke(s2, mat, w)]


def coin(cx, cy, r, mat='p', sign=True):
    out = [body(circle(cx, cy, r), mat), fill(ring(cx, cy, r * 0.8, r * 0.07), 'p-22')]
    if sign: out += dollar(cx, cy, r * 0.95, 'p-30', r * 0.15, False)
    return out


def note(x, y, w, h, mat='p'):
    return [body(rrect(x, y, w, h, 7), mat, form='plate', depth=3), fill(rrect(x + 6, y + 6, w - 12, h - 12, 4) + rrect(x + 8.5, y + 8.5, w - 17, h - 17, 3), 'p-22'),
            fill(ellipse(x + w / 2, y + h / 2, h * 0.28, h * 0.28), 'p-22')]


item('coin', CAT, 'money, cash, gold, payment, price, cents', coin(64, 64, 56), p='gold')

item('coin-stack', CAT, 'savings, money, coins, wealth, budget, invest', [
    *[s for y in (96, 82, 68, 54) for s in (body(rrect(22, y, 84, 20, 10), 'p', form='cyl', shine=False), fill(ellipse(64, y + 3, 40, 6), 'p+18'))],
    *coin(64, 44, 30),
], p='gold')

item('banknote', CAT, 'money, cash, bill, payment, dollar, pay', [*note(6, 28, 116, 72)], p='green')

item('cash-stack', CAT, 'money, rich, salary, earnings, payday, cash', [
    body(rrect(10, 58, 108, 54, 7), 'p-18', form='plate', depth=4), body(rrect(14, 44, 104, 54, 7), 'p-8', form='plate', depth=0),
    *note(18, 30, 100, 56), body(rrect(58, 26, 18, 64, 3), 's', form='plate', depth=0),
], p='green', s='#F2E8C9')

item('money-bag', CAT, 'rich, savings, profit, wealth, fund, treasure', [
    body(blob([(64, 36), (96, 52), (112, 84), (100, 114), (64, 120), (28, 114), (16, 84), (32, 52)], 1.0), 'p'),
    body(rpoly([(44, 10), (84, 10), (72, 34), (56, 34)], 6), 'p'), body(rrect(48, 30, 32, 9, 4.5), 's', form='plate', depth=0),
    *dollar(64, 84, 34, 'p-35', 6, False),
], p='tan', s='brown')

item('wallet', CAT, 'money, payment, pay, finance, spend, purse', [
    body(rrect(18, 24, 88, 36, 8).rot(-8, 60, 40), 's', form='plate', depth=0),
    body(rrect(10, 38, 108, 76, 12), 'p', form='plate'),
    body(rrect(78, 62, 40, 28, (10, 0, 0, 10)), 'p-16', form='plate', depth=0), body(circle(92, 76, 5), 'a', shine=False),
], p='brown', s='green', a='gold')

item('credit-card', CAT, 'payment, card, pay, bank, purchase, checkout', [
    body(rrect(6, 24, 116, 80, 11), 'p', form='plate'),
    fill(rect(6, 40, 116, 15), 'k', o=0.75, clip=rrect(6, 24, 116, 80, 11)),
    body(rrect(18, 64, 22, 16, 4), 'a', form='plate', depth=0),
    stroke(line((18, 92), (42, 92)), 'w', 4.5, o=0.85), stroke(line((52, 92), (76, 92)), 'w', 4.5, o=0.85),
    fill(circle(92, 82, 9), 's', o=0.9), fill(circle(104, 82, 9), 'a', o=0.85),
], p='blue', s='red', a='gold')

item('piggy-bank', CAT, 'savings, save money, budget, deposit, pig, finance', [
    body(ellipse(60, 70, 46, 38), 'p'),
    body(rpoly([(34, 40), (42, 18), (56, 38)], 4), 'p', shine=False),
    body(rrect(94, 56, 22, 28, 9), 'p-6', form='plate', depth=0), fill(circle(101, 66, 2.8) + circle(109, 66, 2.8), 'p-40'),
    fill(circle(78, 58, 4.5), 'k', glint=True),
    body(rrect(32, 96, 14, 20, 5), 'p-10', form='plate', depth=0), body(rrect(66, 96, 14, 20, 5), 'p-10', form='plate', depth=0),
    stroke(line((50, 34), (70, 34)), 'p-40', 5),
    *coin(60, 16, 13, 'a', False),
], p='pink', a='gold')

item('price-tag', CAT, 'price, sale, discount, cost, label, offer', [
    body(rpoly([(12, 54), (54, 12), (114, 12), (116, 70), (74, 114)], 9), 'p', form='plate'),
    fill(circle(92, 34, 8), 'w'), stroke(arc(92, 34, 8, 180, 330), 'k', 3, o=0.4),
    *dollar(64, 66, 28, 'w', 5.5, False),
], p='orange')

item('receipt', CAT, 'invoice, bill, purchase, order, payment, ticket', [
    body(poly([(22, 6), (106, 6), (106, 116), (96, 110), (85, 116), (74, 110), (64, 116), (54, 110), (43, 116), (32, 110), (22, 116)]), 'p', form='plate'),
    *[stroke(line((36, y), (x, y)), 'p-35', 5) for y, x in ((28, 92), (44, 80), (60, 88), (76, 72))],
    stroke(line((36, 94), (60, 94)), 's', 6), stroke(line((76, 94), (92, 94)), 's', 6),
], p='white', s='green')

item('gem', CAT, 'diamond, premium, value, luxury, precious, vip', [
    body(rpoly([(30, 22), (98, 22), (120, 50), (64, 114), (8, 50)], 4), 'p', form='plate', depth=0),
    fill(poly([(8, 50), (120, 50), (98, 22), (30, 22)]), 'p+30', clip=rpoly([(30, 22), (98, 22), (120, 50), (64, 114), (8, 50)], 4)),
    fill(poly([(40, 50), (64, 114), (88, 50)]), 'p+12'), fill(poly([(46, 22), (40, 50), (88, 50), (82, 22)]), 'p+48'),
    fill(poly([(8, 50), (40, 50), (64, 114)]), 'p-14'), sparkle(104, 18, 10, 'w'),
], p='sky')

item('shopping-cart', CAT, 'shop, buy, ecommerce, checkout, store, add to cart', [
    stroke(line((6, 18), (22, 18), (34, 82), (100, 82)), 's', 8),
    body(rpoly([(26, 30), (118, 30), (106, 72), (34, 72)], 7), 'p', form='plate'),
    body(circle(44, 104, 11), 's'), body(circle(92, 104, 11), 's'),
], p='green', s='slate')

item('shopping-bag', CAT, 'shopping, purchase, store, retail, buy, gift', [
    stroke(arc(64, 40, 20, 180, 360), 's', 7),
    body(rpoly([(18, 36), (110, 36), (116, 118), (12, 118)], 9), 'p', form='plate'),
    stroke(arc(64, 50, 16, 20, 160), 'p-35', 6), fill(circle(44, 52, 4) + circle(84, 52, 4), 'p-40'),
], p='pink', s='brown')

item('money-wings', CAT, 'spending, money gone, expensive, cost, flying money, pay out', [
    body(rpoly([(4, 40), (40, 52), (36, 72), (14, 66)], 6), 'w'), body(rpoly([(124, 40), (88, 52), (92, 72), (114, 66)], 6), 'w'),
    *note(30, 42, 68, 44),
], p='green')
