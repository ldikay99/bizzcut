"""Business, office and tech."""
import math

from kit import (P, Path, arc, band, blob, body, capsule, circle, drop, ellipse, fill, glyph, item, line, poly, quad, rect, ring, rpoly,
                 rrect, sector, sparkle, star, stroke)

CAT = 'tech'


def screen(x, y, w, h, mat='p', inner='s'):
    return [body(rrect(x, y, w, h, 9), mat, form='plate'), fill(rrect(x + 6, y + 6, w - 12, h - 12, 5), inner)]


item('laptop', CAT, 'computer, work, online, remote, notebook, office', [
    *screen(18, 18, 92, 66, 'p', 's'),
    fill(rrect(30, 32, 40, 8, 3), 'w', o=0.85), fill(rrect(30, 46, 56, 8, 3), 'w', o=0.6), fill(rrect(30, 60, 30, 8, 3), 'a'),
    body(rpoly([(10, 88), (118, 88), (124, 104), (4, 104)], 6), 'p', form='plate', depth=3), fill(rrect(52, 90, 24, 5, 2.5), 'p-24'),
], p='silver', s='navy', a='teal')

item('desktop', CAT, 'computer, monitor, screen, office, workstation, pc', [
    body(rpoly([(52, 88), (76, 88), (82, 112), (46, 112)], 3), 'p-10', form='plate', depth=0), body(rrect(34, 108, 60, 10, 5), 'p', form='plate', depth=3),
    *screen(6, 12, 116, 80, 'p', 's'), fill(rrect(18, 26, 50, 30, 4), 'a'), fill(rrect(74, 26, 36, 12, 3), 'w', o=0.6), fill(rrect(74, 44, 28, 12, 3), 'w', o=0.4),
], p='slate', s='navy', a='sky')

item('rocket', CAT, 'launch, startup, growth, fast, boost, takeoff', [
    body(Path([('M', 40, 92), ('C', 26, 104, 26, 116, 22, 124), ('C', 32, 120, 44, 116, 56, 104), ('Z',)]), 'a', form='flat'),
    body(rpoly([(34, 70), (16, 76), (8, 98), (36, 88)], 6), 's', form='plate', depth=0),
    body(rpoly([(58, 94), (52, 112), (30, 120), (40, 92)], 6), 's', form='plate', depth=0),
    body(Path([('M', 116, 12), ('C', 118, 44, 100, 72, 64, 96), ('L', 32, 64), ('C', 56, 28, 84, 10, 116, 12), ('Z',)]), 'p'),
    fill(Path([('M', 116, 12), ('C', 116.5, 22, 115, 30, 112, 36), ('L', 92, 16), ('C', 98, 13, 106, 11.5, 116, 12), ('Z',)]), 's'),
    body(circle(82, 46, 12), '#6CC6FF'), fill(ring(82, 46, 12, 3.5), 'p-24'),
], p='white', s='red', a='orange')

item('chart-up', CAT, 'growth, results, increase, analytics, sales up, progress', [
    body(rrect(8, 8, 112, 112, 20), 'w', form='plate'),
    *[body(rrect(x, y, 16, 104 - y, 4), 'p', form='plate', depth=0) for x, y in ((22, 76), (44, 62), (66, 48), (88, 30))],
    *glyph(line((20, 62), (46, 44), (66, 52), (100, 18)), 's', 7),
], p='blue', s='green')

item('chart-down', CAT, 'decline, loss, drop, decrease, falling, bad results', [
    body(rrect(8, 8, 112, 112, 20), 'w', form='plate'),
    *[body(rrect(x, y, 16, 104 - y, 4), 'p', form='plate', depth=0) for x, y in ((22, 30), (44, 46), (66, 60), (88, 76))],
    *glyph(line((20, 26), (46, 48), (66, 40), (100, 76)), 's', 7),
], p='slate', s='red')

item('bar-chart', CAT, 'statistics, data, report, analytics, metrics, dashboard', [
    *[body(rrect(x, y, 22, 116 - y, 6), m, form='plate') for x, y, m in ((10, 60, 's'), (40, 34, 'p'), (70, 74, 'a'), (100 - 4, 14, 'p'))],
], p='blue', s='teal', a='orange')

item('pie-chart', CAT, 'share, percentage, data, market share, report, breakdown', [
    body(circle(60, 68, 50), 'p'), body(sector(68, 60, 50, -90, 20), 's'), fill(sector(60, 68, 50, 110, 160), 'a'),
], p='blue', s='orange', a='teal')

item('target', CAT, 'goal, aim, bullseye, focus, objective, strategy', [
    body(circle(58, 70, 52), 'w'), fill(ring(58, 70, 42, 10), 'p'), fill(ring(58, 70, 22, 9), 'p'), body(circle(58, 70, 7), 'p', shine=False),
    stroke(line((60, 68), (110, 18)), 's', 5), fill(rpoly([(104, 10), (118, 10), (118, 24), (110, 30), (98, 18)], 3), 'a'),
], p='red', s='slate', a='orange')

item('trophy', CAT, 'winner, award, champion, first place, success, prize', [
    stroke(arc(30, 46, 16, 90, 270), 'p', 7), stroke(arc(98, 46, 16, -90, 90), 'p', 7),
    body(Path([('M', 26, 18), ('L', 102, 18), ('C', 102, 62, 86, 82, 64, 84), ('C', 42, 82, 26, 62, 26, 18), ('Z',)]), 'p'),
    body(rrect(56, 80, 16, 16, 3), 'p-12', form='cyl'), body(rrect(36, 94, 56, 24, 6), 's', form='plate'),
    fill(rrect(50, 101, 28, 9, 2), 'p'), fill(star(64, 46, 13, 6, 5, rr=1.2), 'w', o=0.85),
], p='gold', s='brown')

item('medal', CAT, 'award, first, winner, achievement, prize, best', [
    body(rpoly([(30, 4), (56, 4), (72, 50), (50, 58)], 4), 's', form='plate', depth=0), body(rpoly([(98, 4), (72, 4), (56, 50), (78, 58)], 4), 'a', form='plate', depth=0),
    body(circle(64, 82, 38), 'p'), fill(ring(64, 82, 29, 3.5), 'p-20'), fill(star(64, 82, 18, 8, 5, rr=1.5), 'p-24'),
], p='gold', s='blue', a='red')

item('light-bulb', CAT, 'idea, tip, insight, creative, think, solution', [
    body(Path([('M', 64, 6), ('C', 92, 6, 108, 26, 108, 50), ('C', 108, 70, 90, 80, 86, 94), ('L', 42, 94), ('C', 38, 80, 20, 70, 20, 50),
               ('C', 20, 26, 36, 6, 64, 6), ('Z',)]), 'p'),
    stroke(line((50, 92), (54, 62), (64, 70), (74, 62), (78, 92)), 'p-30', 4),
    body(rrect(42, 92, 44, 26, 8), 's', form='cyl'), fill(rect(42, 100, 44, 3.5) + rect(42, 108, 44, 3.5), 's-25', clip=rrect(42, 92, 44, 26, 8)),
], p='yellow', s='silver')

item('lock', CAT, 'secure, privacy, locked, safe, password, protected', [
    stroke(Path(arc(64, 50, 26, 180, 360).segs) + Path([('M', 38, 50), ('L', 38, 60)]) + Path([('M', 90, 50), ('L', 90, 60)]), 's', 11),
    body(rrect(18, 54, 92, 66, 16), 'p', form='plate'), body(circle(64, 82, 9), 'p-40', shine=False), fill(rrect(60, 84, 8, 18, 3), 'p-40'),
], p='gold', s='silver')

item('unlock', CAT, 'open, unlocked, access, free, available, unlock', [
    stroke(Path(arc(84, 40, 24, 180, 360).segs) + Path([('M', 108, 40), ('L', 108, 56)]) + Path([('M', 60, 40), ('L', 60, 58)]), 's', 11),
    body(rrect(10, 56, 88, 64, 16), 'p', form='plate'), body(circle(54, 82, 9), 'p-40', shine=False), fill(rrect(50, 84, 8, 18, 3), 'p-40'),
], p='green', s='silver')

item('key', CAT, 'access, password, unlock, solution, home, secret', [
    body(rpoly([(52, 64), (116, 64), (116, 76), (106, 76), (106, 90), (94, 90), (94, 76), (84, 76), (84, 86), (72, 86), (72, 76), (52, 76)], 3), 'p', form='plate'),
    body(circle(36, 70, 28) + circle(28, 70, 9), 'p'),
], p='gold')

item('briefcase', CAT, 'work, business, job, career, office, professional', [
    stroke(rrect(44, 14, 40, 26, 9), 'p-30', 8),
    body(rrect(8, 32, 112, 84, 14), 'p', form='plate'), fill(rect(8, 64, 112, 6), 'p-25', clip=rrect(8, 32, 112, 84, 14)),
    body(rrect(54, 58, 20, 18, 4), 's', form='plate', depth=0),
], p='brown', s='gold')

item('folder', CAT, 'files, documents, archive, project, organize, storage', [
    body(rpoly([(8, 20), (50, 20), (60, 32), (120, 32), (120, 112), (8, 112)], 10), 'p-18', form='plate', depth=0),
    fill(rrect(18, 38, 92, 50, 4), 'w'),
    body(rpoly([(4, 52), (124, 52), (116, 114), (12, 114)], 9), 'p', form='plate'),
], p='sky')

item('document', CAT, 'file, page, report, paper, contract, text', [
    body(poly([(22, 6), (84, 6), (108, 30), (108, 122), (22, 122)]), 'p', form='plate'),
    fill(poly([(84, 6), (108, 30), (84, 30)]), 'p-16'),
    *[stroke(line((36, y), (x, y)), 's', 6) for y, x in ((48, 92), (64, 92), (80, 82), (96, 66))],
], p='white', s='#9AA6BA')

item('clipboard-check', CAT, 'tasks, checklist, done, plan, todo, audit', [
    body(rrect(14, 14, 100, 108, 14), 'p', form='plate'), fill(rrect(24, 26, 80, 88, 6), 'w'),
    body(rrect(40, 6, 48, 18, 7), 's', form='plate', depth=2),
    *glyph(line((34, 54), (42, 62), (56, 46)), 'a', 6), stroke(line((64, 54), (92, 54)), 'w-30', 6),
    *glyph(line((34, 86), (42, 94), (56, 78)), 'a', 6), stroke(line((64, 86), (92, 86)), 'w-30', 6),
], p='brown', s='slate', a='green')

item('magnifier', CAT, 'search, find, zoom, look, explore, research', [
    body(capsule(76, 76, 112, 112, 10), 's', form='cyl'),
    body(ring(52, 52, 42, 11), 'p'), fill(circle(52, 52, 31), '#CFEBFF', o=0.55),
    stroke(arc(52, 52, 22, 200, 255), 'w', 5, o=0.8),
], p='slate', s='slate')

item('gear', CAT, 'settings, process, system, tools, engineering, setup', [
    body(star(64, 64, 58, 46, 8, rot=-90 + 22.5, rr=5) + circle(64, 64, 18), 'p'),
], p='grey')

item('shield-check', CAT, 'security, protection, safe, verified, trust, guarantee', [
    body(Path([('M', 64, 4), ('C', 82, 14, 98, 18, 114, 18), ('C', 114, 70, 98, 104, 64, 124), ('C', 30, 104, 14, 70, 14, 18),
               ('C', 30, 18, 46, 14, 64, 4), ('Z',)]), 'p'),
    *glyph(line((40, 64), (58, 82), (90, 48)), 'w', 12),
], p='blue')

item('globe', CAT, 'web, website, internet, worldwide, online, language', [
    body(circle(64, 64, 56), 'p'),
    stroke(ellipse(64, 64, 24, 56), 'w', 5, o=0.8), stroke(line((64, 8), (64, 120)), 'w', 5, o=0.8), stroke(line((8, 64), (120, 64)), 'w', 5, o=0.8),
    stroke(quad(18, 34, 64, 46, 110, 34), 'w', 5, o=0.8), stroke(quad(18, 94, 64, 82, 110, 94), 'w', 5, o=0.8),
], p='teal')

item('wifi', CAT, 'internet, wireless, connection, online, signal, network', [
    *glyph(arc(64, 104, 84, 225, 315), 'p', 13), *glyph(arc(64, 104, 56, 225, 315), 'p', 13), *glyph(arc(64, 104, 28, 225, 315), 'p', 13),
    body(circle(64, 104, 9), 'p', shine=False),
], p='blue')

item('battery', CAT, 'energy, charge, power, full, level, recharge', [
    body(rrect(114, 50, 10, 28, 4), 'p', form='flat'), body(rrect(4, 30, 112, 68, 14), 'p', form='plate'), fill(rrect(12, 38, 96, 52, 8), 'w'),
    *[body(rrect(18 + i * 22, 44, 18, 40, 4), 's', form='plate', depth=0) for i in range(4)],
], p='slate', s='green')

item('robot', CAT, 'ai, bot, automation, assistant, machine, chatbot', [
    body(capsule(64, 22, 64, 8, 3), 's', form='flat'), body(circle(64, 8, 6), 'a'),
    body(rrect(10, 52, 12, 30, 5), 's', form='plate', depth=0), body(rrect(106, 52, 12, 30, 5), 's', form='plate', depth=0),
    body(rrect(18, 22, 92, 88, 26), 'p', form='plate'), fill(rrect(28, 40, 72, 44, 18), 'k'),
    body(ellipse(48, 60, 8, 10), 'a', shine=False), body(ellipse(80, 60, 8, 10), 'a', shine=False), stroke(quad(54, 74, 64, 80, 74, 74), 'a', 4),
], p='silver', s='slate', a='sky')

item('location-pin', CAT, 'place, address, map, find us, location, local', [
    fill(ellipse(64, 118, 22, 6), 'k', o=0.18),
    body(Path([('M', 64, 120), ('C', 50, 96, 18, 74, 18, 48), ('C', 18, 22, 40, 4, 64, 4), ('C', 88, 4, 110, 22, 110, 48), ('C', 110, 74, 78, 96, 64, 120), ('Z',)])
         + circle(64, 48, 17), 'p'),
], p='red')

item('house', CAT, 'home, real estate, property, building, family, rent', [
    body(rrect(80, 18, 14, 30, 3), 's', form='plate', depth=0),
    body(rpoly([(22, 56), (64, 22), (106, 56), (106, 118), (22, 118)], 6), 'w', form='plate'),
    body(rpoly([(6, 62), (64, 12), (122, 62), (114, 70), (64, 28), (14, 70)], 5), 'p', form='plate'),
    body(rrect(52, 80, 24, 38, (10, 10, 0, 0)), 's', form='plate', depth=0), fill(rrect(30, 70, 16, 16, 3) + rrect(82, 70, 16, 16, 3), 'a'),
], p='red', s='brown', a='sky')

item('store', CAT, 'shop, business, local, retail, small business, open', [
    body(rrect(14, 52, 100, 66, 6), 'w', form='plate'),
    body(rrect(22, 72, 36, 30, 4), 'a', form='plate', depth=0), body(rrect(68, 72, 30, 46, 4), 's', form='plate', depth=0),
    *[body(Path(arc(16 + 24 * i, 48, 12, 0, 180).segs) + Path([('L', 4 + 24 * i, 20), ('L', 28 + 24 * i, 20), ('Z',)]), 'p' if i % 2 == 0 else 'w', form='flat', shade=False) for i in range(5)],
], p='red', s='brown', a='sky')

item('team', CAT, 'people, group, community, users, staff, audience', [
    body(circle(32, 46, 15), 's'), body(Path(arc(32, 102, 26, 180, 360).segs + [('Z',)]), 's', form='plate', depth=0),
    body(circle(96, 46, 15), 's'), body(Path(arc(96, 102, 26, 180, 360).segs + [('Z',)]), 's', form='plate', depth=0),
    body(circle(64, 40, 19), 'p'), body(Path(arc(64, 110, 34, 180, 360).segs + [('Z',)]), 'p', form='plate', depth=0),
], p='blue', s='sky')
