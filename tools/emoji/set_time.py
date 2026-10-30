"""Time and calendar."""
from kit import sector, arc, band, body, capsule, circle, ellipse, fill, glyph, item, line, poly, quad, rect, ring, rpoly, rrect, stroke

CAT = 'time'


def face_clock(cx, cy, r, h1=(0, -0.55), h2=(0.42, 0.18)):
    out = [body(circle(cx, cy, r), 'p'), body(circle(cx, cy, r * 0.8), 'w', shine=False)]
    for i in range(12):
        import math
        a = math.radians(i * 30); L = 0.1 if i % 3 else 0.16
        out.append(stroke(line((cx + r * 0.7 * math.cos(a), cy + r * 0.7 * math.sin(a)), (cx + r * (0.7 - L) * math.cos(a), cy + r * (0.7 - L) * math.sin(a))), 'k', 2.2 if i % 3 else 3.4, o=0.55))
    out += [stroke(line((cx, cy), (cx + r * h1[0], cy + r * h1[1])), 'k', r * 0.1), stroke(line((cx, cy), (cx + r * h2[0], cy + r * h2[1])), 's', r * 0.08),
            fill(circle(cx, cy, r * 0.09), 'k')]
    return out


def calendar(mark=None):
    page = rrect(10, 16, 108, 102, 16)
    out = [body(page, 'w', form='plate'), fill(rect(10, 16, 108, 30), 'p', clip=page),
           body(rrect(32, 6, 11, 22, 5.5), 'k', form='flat'), body(rrect(85, 6, 11, 22, 5.5), 'k', form='flat')]
    for r in range(3):
        for c in range(4):
            out.append(fill(rrect(24 + c * 22, 56 + r * 18, 13, 11, 3), 'w-20'))
    if mark == 'check':
        out += [body(circle(92, 92, 26), 's'), *glyph(line((79, 92), (88, 101), (105, 83)), 'w', 7)]
    elif mark == 'cross':
        out += [body(circle(92, 92, 26), 'a'), *glyph(line((82, 82), (102, 102)), 'w', 7), *glyph(line((102, 82), (82, 102)), 'w', 7)]
    return out


item('clock', CAT, 'time, hour, schedule, deadline, wait, appointment', face_clock(64, 64, 56), p='blue', s='red')

item('alarm-clock', CAT, 'wake up, morning, alarm, reminder, deadline, early', [
    body(capsule(26, 112, 36, 98, 5), 'k', form='flat'), body(capsule(102, 112, 92, 98, 5), 'k', form='flat'),
    body(circle(26, 26, 17), 'p', clip=rect(-20, -20, 70, 70) + circle(64, 68, 50)), body(circle(102, 26, 17), 'p', clip=rect(60, -20, 90, 70) + circle(64, 68, 50)),
    *face_clock(64, 68, 48, (0, -0.55), (0.45, -0.1)),
], p='red', s='red')

item('hourglass', CAT, 'waiting, time, patience, loading, countdown, sand', [
    body(rrect(22, 6, 84, 14, 6), 'p', form='plate', depth=2), body(rrect(22, 108, 84, 14, 6), 'p', form='plate', depth=2),
    fill(rpoly([(32, 20), (96, 20), (96, 30), (68, 64), (96, 98), (96, 108), (32, 108), (32, 98), (60, 64), (32, 30)], 6), '#DDEEFF', o=0.75),
    fill(rpoly([(42, 34), (86, 34), (64, 58)], 4), 's'), fill(rpoly([(64, 80), (90, 104), (38, 104)], 4), 's'),
    stroke(line((64, 62), (64, 96)), 's', 3),
], p='brown', s='gold')

item('stopwatch', CAT, 'timer, speed, fast, sprint, race, measure', [
    body(rrect(54, 4, 20, 14, 4), 'p', form='plate', depth=2), body(rrect(60, 14, 8, 12, 2), 'p', form='flat'),
    body(capsule(98, 26, 106, 34, 5), 'p', form='flat'),
    *face_clock(64, 72, 50, (0, -0.6), (0, -0.6)),
], p='slate', s='red')

item('calendar', CAT, 'date, schedule, plan, event, month, agenda', calendar(), p='red')

item('calendar-check', CAT, 'appointment, booked, confirmed, scheduled, reservation, done', calendar('check'), p='blue', s='green')

item('calendar-cross', CAT, 'cancelled, missed, unavailable, closed, no appointment, busy', calendar('cross'), p='blue', a='red')

item('timer', CAT, 'countdown, limited time, hurry, deadline, offer ends, ticking', [
    body(rrect(54, 4, 20, 13, 4), 'p', form='plate', depth=2),
    body(circle(64, 70, 52), 'p'), body(circle(64, 70, 42), 'w', shine=False),
    fill(sector(64, 70, 34, -90, 150), 's'), fill(circle(64, 70, 5), 'k'),
], p='orange', s='orange')

item('watch', CAT, 'wristwatch, time, smartwatch, wearable, fitness, hours', [
    body(rrect(40, 2, 48, 30, 8), 's', form='plate', depth=0), body(rrect(40, 96, 48, 30, 8), 's', form='plate', depth=0),
    body(rrect(28, 24, 72, 80, 22), 'p', form='plate'), body(rrect(36, 32, 56, 64, 16), 'k', form='flat'),
    stroke(line((64, 64), (64, 44)), 'w', 4.5), stroke(line((64, 64), (78, 70)), 'a', 4), body(capsule(104, 52, 104, 64, 4), 'p', form='flat'),
], p='silver', s='slate', a='orange')
