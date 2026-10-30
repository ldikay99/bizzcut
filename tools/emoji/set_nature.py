"""Weather, plants and nature."""
import math

from kit import (P, arc, blob, body, capsule, circle, cloud, drop, ellipse, fill, glyph, item, line, poly, quad, rect, rpoly, rrect,
                 sector, star, stroke)

CAT = 'nature'


def leaf(cx, cy, w, h, rot=0):
    """A pointed leaf, tip up, centred on (cx, cy)."""
    from kit import Path
    p = Path([('M', cx, cy - h / 2), ('C', cx + w * 0.62, cy - h * 0.22, cx + w * 0.5, cy + h * 0.38, cx, cy + h / 2),
              ('C', cx - w * 0.5, cy + h * 0.38, cx - w * 0.62, cy - h * 0.22, cx, cy - h / 2), ('Z',)])
    return p.rot(rot, cx, cy)


def rays(cx, cy, r0, r1, n, mat, w, a0=0):
    return [stroke(line((cx + r0 * math.cos(math.radians(a0 + i * 360 / n)), cy + r0 * math.sin(math.radians(a0 + i * 360 / n))),
                        (cx + r1 * math.cos(math.radians(a0 + i * 360 / n)), cy + r1 * math.sin(math.radians(a0 + i * 360 / n)))), mat, w) for i in range(n)]


item('sun', CAT, 'sunny, summer, bright, morning, hot, weather', [
    body(star(64, 64, 60, 44, 12, rr=5), 's', shine=False), body(circle(64, 64, 38), 'p'),
], p='yellow', s='orange')

item('moon', CAT, 'night, sleep, crescent, evening, dark mode, dream', [
    body(circle(60, 64, 52), 'p', clip=rect(-10, -10, 150, 150) + circle(88, 44, 44)),
    fill(circle(40, 70, 6), 'p-14', clip=circle(60, 64, 52)), fill(circle(54, 98, 4), 'p-14'), fill(circle(28, 50, 3.5), 'p-14'),
], p='#FFD866')

item('cloud', CAT, 'weather, cloudy, sky, storage, soft, overcast', [body(cloud(64, 70, 116, 64), 'p')], p='white')

item('rain', CAT, 'rainy, weather, storm, wet, umbrella, shower', [
    body(cloud(64, 50, 112, 60), 'p'),
    *[body(drop(x, y, 6, 12), 's', shine=False) for x, y in ((38, 100), (64, 112), (90, 100))],
], p='silver', s='sky')

item('storm', CAT, 'thunder, lightning, weather, power, dramatic, bad weather', [
    body(cloud(64, 48, 112, 60), 'p'),
    body(rpoly([(70, 66), (44, 100), (62, 100), (54, 124), (86, 88), (68, 88), (78, 66)], 3), 's'),
], p='slate', s='yellow')

item('rainbow', CAT, 'hope, colourful, pride, happy, after rain, magic', [
    body(sector(64, 96, 58, 180, 360, 47), '#F2464B', shine=False), body(sector(64, 96, 47, 180, 360, 36), '#FFB13D', shine=False),
    body(sector(64, 96, 36, 180, 360, 25), '#35C36B', shine=False), body(sector(64, 96, 25, 180, 360, 15), '#3B8CFF', shine=False),
    body(cloud(22, 100, 40, 24), 'w'), body(cloud(106, 100, 40, 24), 'w'),
])

item('snowflake', CAT, 'winter, cold, snow, frozen, christmas, ice', [
    *[s for a in range(0, 360, 60) for s in glyph(line((64, 64), (64 + 54 * math.cos(math.radians(a)), 64 + 54 * math.sin(math.radians(a)))), 'p', 9)],
    *[s for a in range(0, 360, 60) for s in glyph(line((64 + 22 * math.cos(math.radians(a - 28)) + 12 * math.cos(math.radians(a)), 64 + 22 * math.sin(math.radians(a - 28)) + 12 * math.sin(math.radians(a))),
                                                       (64 + 36 * math.cos(math.radians(a)), 64 + 36 * math.sin(math.radians(a))),
                                                       (64 + 22 * math.cos(math.radians(a + 28)) + 12 * math.cos(math.radians(a)), 64 + 22 * math.sin(math.radians(a + 28)) + 12 * math.sin(math.radians(a)))), 'p', 8)],
], p='sky')

item('droplet', CAT, 'water, drop, liquid, hydrate, oil, rain', [body(drop(64, 80, 40, 74), 'p')], p='blue')

item('sprout', CAT, 'grow, growth, plant, seedling, start, eco', [
    body(capsule(64, 116, 64, 62, 5), 'p-20', shine=False),
    body(leaf(40, 50, 36, 56, -55), 'p'), body(leaf(86, 40, 40, 64, 50), 'p'),
    body(ellipse(64, 116, 40, 9), 's', shine=False),
], p='green', s='brown')

item('flower', CAT, 'blossom, spring, gift, beauty, garden, bloom', [
    *[body(ellipse(64 + 28 * math.cos(math.radians(a)), 64 + 28 * math.sin(math.radians(a)), 24, 24), 'p') for a in range(-90, 270, 72)],
    body(circle(64, 64, 20), 's'),
], p='pink', s='yellow')

item('tree', CAT, 'nature, forest, park, eco, green, growth', [
    body(rrect(54, 76, 20, 46, 6), 's', form='cyl'),
    body(blob([(64, 6), (92, 18), (110, 46), (102, 76), (76, 92), (50, 92), (24, 76), (18, 46), (36, 18)], 1.0), 'p'),
], p='green', s='brown')

item('leaf', CAT, 'nature, eco, green, organic, natural, plant', [
    body(leaf(64, 60, 76, 104, 35), 'p'),
    stroke(quad(34, 104, 60, 66, 92, 26), 'p-28', 4.5), stroke(line((18, 118), (36, 100)), 'p-28', 5),
], p='green')

item('earth', CAT, 'world, global, planet, international, globe, environment', [
    body(circle(64, 64, 56), 'p'),
    fill(blob([(30, 26), (52, 22), (60, 36), (50, 52), (56, 66), (42, 78), (32, 64), (20, 52)], 1.0), 's', clip=circle(64, 64, 56)),
    fill(blob([(76, 50), (98, 46), (114, 62), (106, 84), (88, 104), (76, 88), (82, 72)], 1.0), 's', clip=circle(64, 64, 56)),
    fill(blob([(40, 100), (58, 96), (62, 112), (46, 118)], 1.0), 's', clip=circle(64, 64, 56)),
], p='blue', s='green')

item('mountain', CAT, 'adventure, peak, goal, outdoor, travel, summit', [
    body(rpoly([(4, 112), (46, 30), (88, 112)], 5), 's', form='plate'),
    body(rpoly([(34, 112), (82, 18), (124, 112)], 5), 'p', form='plate'),
    fill(rpoly([(82, 18), (96, 46), (88, 42), (80, 50), (70, 42)], 3), 'w'),
], p='slate', s='#7C8799')
