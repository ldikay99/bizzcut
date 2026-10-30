"""Hands and gestures. Our hand: chunky rounded fingers (capsules) over a soft palm, a coloured cuff, finger creases in
a darker skin tone; p = skin (recolourable: the skin tone), s = cuff, a = motion marks."""
from kit import P, Part, line, arc, body, capsule, circle, ellipse, fill, item, quad, rrect, stroke

CAT = 'hands'
CREASE = 'p-24'


def xf(parts, f):
    """Parts with every path (and clip) moved by f(path)."""
    out = []
    for p in parts:
        kw = dict(p.kw)
        if kw.get('clip') is not None: kw['clip'] = f(kw['clip'])
        out.append(Part(p.kind, f(p.path), p.mat, **kw))
    return out


def finger(x0, y0, x1, y1, r=6.4, mat='p'):
    return body(capsule(x0, y0, x1, y1, r), mat, shine=False)


def cuff(x, y, w, h, r=5):
    return body(rrect(x, y, w, h, r), 's', form='plate', depth=0)


def motion(side='left', cx=64, cy=64):
    """Two short arcs beside the hand (waving / clapping)."""
    if side == 'left':
        return [stroke(arc(cx, cy, 50, 200, 232), 'a', 4.2), stroke(arc(cx, cy, 58, 205, 228), 'a', 4.2)]
    return [stroke(arc(cx, cy, 50, -52, -20), 'a', 4.2), stroke(arc(cx, cy, 58, -48, -25), 'a', 4.2)]


# ---------- poses ----------
def open_hand():
    """A raised open hand, palm to the viewer, fingers up, thumb out to the left."""
    return [
        cuff(43, 106, 44, 16),
        finger(36, 84, 20, 60, 7.4),
        body(rrect(34, 54, 60, 56, (12, 12, 26, 24)), 'p'),
        finger(44, 62, 43, 26, 6.6), finger(57, 60, 57, 16, 6.8), finger(70, 60, 71, 19, 6.8), finger(83, 64, 85, 32, 6.2),
        stroke(quad(44, 92, 54, 96, 66, 92), CREASE, 2.4, o=0.8),
    ]


def thumbs_up():
    blk = rrect(42, 50, 50, 58, (10, 14, 16, 14))
    return [
        cuff(88, 52, 20, 58, 6),
        finger(58, 56, 58, 16, 9.6),
        body(blk, 'p'),
        finger(36, 62, 66, 62, 7.2), finger(36, 76, 66, 76, 7.2), finger(37, 90, 66, 90, 7.2), finger(40, 103, 66, 103, 6.4),
        stroke(quad(60, 34, 64, 37, 67, 34), CREASE, 2.2, o=0.8),
    ]


def point_up():
    """A fist with the index finger up."""
    return [
        cuff(41, 106, 44, 16),
        body(rrect(36, 52, 56, 58, (14, 16, 22, 22)), 'p'),
        finger(51, 64, 51, 12, 7.4),
        finger(60, 66, 86, 66, 7.4), finger(60, 80, 86, 80, 7.4), finger(62, 93, 84, 93, 6.6),
        finger(30, 92, 56, 78, 7.6),
        stroke(quad(46, 40, 51, 43, 56, 40), CREASE, 2.2, o=0.8),
    ]


def fist():
    """A raised fist seen from the front: four knuckles on top, the thumb across."""
    return [
        cuff(40, 106, 48, 16),
        body(rrect(30, 40, 68, 70, (20, 20, 22, 22)), 'p'),
        finger(40, 36, 40, 64, 8.4), finger(57, 33, 57, 64, 8.6), finger(74, 34, 74, 64, 8.6), finger(89, 40, 89, 64, 7.8),
        body(capsule(30, 76, 72, 70, 9.2), 'p', shine=False),
    ]


def victory():
    return [
        cuff(40, 106, 46, 16),
        body(rrect(34, 58, 58, 52, (14, 14, 22, 22)), 'p'),
        finger(54, 64, 38, 16, 7.0), finger(68, 64, 84, 16, 7.0),
        finger(64, 72, 88, 72, 6.8), finger(64, 85, 86, 85, 6.4),
        finger(30, 96, 64, 84, 7.4),
    ]


def ok_hand():
    ring = circle(44, 72, 19) + circle(44, 72, 8.5)
    return [
        cuff(48, 106, 44, 16),
        body(rrect(46, 62, 50, 48, (12, 14, 22, 22)), 'p'),
        finger(70, 66, 70, 20, 6.8), finger(83, 68, 87, 26, 6.4), finger(94, 74, 102, 40, 5.8),
        body(ring, 'p', shine=False),
        stroke(quad(30, 64, 33, 57, 40, 54), CREASE, 2.2, o=0.75),
    ]


def call_me():
    return [
        cuff(46, 104, 40, 18),
        body(rrect(36, 50, 56, 56, (14, 14, 20, 20)), 'p'),
        finger(46, 56, 22, 24, 8.4),
        finger(84, 82, 108, 104, 7.0),
        finger(52, 60, 84, 60, 7.0), finger(52, 73, 84, 73, 7.0), finger(54, 86, 82, 86, 6.6),
    ]


def pray():
    left = rrect(30, 22, 32, 84, (16, 4, 4, 16))
    out = []
    for flip in (False, True):
        hand = [body(left.rot(8, 62, 106), 'p'), stroke(quad(40, 54, 46, 52, 52, 54).rot(8, 62, 106), CREASE, 2.2, o=0.75),
                stroke(quad(38, 68, 45, 66, 52, 68).rot(8, 62, 106), CREASE, 2.2, o=0.75)]
        out += xf(hand, (lambda p: p.flip(64)) if flip else (lambda p: p))
    return [cuff(22, 102, 40, 18, 6), cuff(66, 102, 40, 18, 6)] + out


def muscle():
    arm = P(_muscle_path())
    return [
        body(arm, 'p', light=(0.4, 0.3)),
        body(rrect(14, 92, 18, 26, 5), 's', form='plate', depth=0),
        stroke(quad(60, 58, 70, 64, 76, 58), CREASE, 2.6, o=0.8),
        stroke(quad(80, 30, 86, 34, 90, 30), CREASE, 2.2, o=0.75),
    ]


def _muscle_path():
    from kit import blob
    return blob([(26, 92), (40, 80), (60, 78), (70, 62), (72, 44), (66, 28), (74, 14), (92, 12), (102, 22), (100, 34), (92, 40),
                 (96, 60), (100, 82), (88, 104), (60, 112), (30, 114)], 0.9)


# ---------- items ----------
item('thumbs-up', CAT, 'like, approve, good, yes, ok, agree, great', thumbs_up(), p='skin', s='blue', a='orange')

item('thumbs-down', CAT, 'dislike, bad, no, disapprove, wrong, reject', xf(thumbs_up(), lambda p: p.rot(180)), p='skin', s='blue', a='orange')

item('raised-hand', CAT, 'stop, hi, palm, high five, hand up, wait', open_hand(), p='skin', s='blue', a='orange')

item('wave', CAT, 'hello, hi, bye, goodbye, greeting, waving', xf(open_hand(), lambda p: p.rot(-18, 64, 110)) + motion('right', 64, 76) + motion('left', 64, 76),
     p='skin', s='blue', a='orange')

item('point-up', CAT, 'up, above, attention, look up, this, index finger', point_up(), p='skin', s='blue', a='orange')

item('point-right', CAT, 'right, next, this, look, direction, index finger', xf(point_up(), lambda p: p.rot(90)), p='skin', s='blue', a='orange')

item('point-left', CAT, 'left, back, previous, look, direction, index finger', xf(point_up(), lambda p: p.rot(90).flip()), p='skin', s='blue', a='orange')

item('point-down', CAT, 'down, below, here, look down, link below, index finger', xf(point_up(), lambda p: p.rot(180).flip()), p='skin', s='blue', a='orange')

item('fist', CAT, 'power, strength, fight, solidarity, punch, raised fist', fist(), p='skin', s='blue', a='orange')

item('victory', CAT, 'peace, two, win, v sign, yeah, cheers', victory(), p='skin', s='blue', a='orange')

item('ok-hand', CAT, 'okay, perfect, fine, all good, nice, agreed', ok_hand(), p='skin', s='blue', a='orange')

item('call-me', CAT, 'phone, call, shaka, hang loose, chill, contact', xf(call_me(), lambda p: p.rot(-10)), p='skin', s='blue', a='orange')

item('pray', CAT, 'please, thanks, thank you, hope, grateful, namaste', pray(), p='skin', s='blue', a='orange')

item('muscle', CAT, 'strong, strength, gym, fitness, power, flex', muscle(), p='skin', s='blue', a='orange')

item('clap', CAT, 'applause, bravo, congrats, well done, clapping, celebrate',
     xf(open_hand(), lambda p: p.scale(0.74, 0.74, 64, 116).rot(16, 64, 116).move(-17, 0))
     + xf(open_hand(), lambda p: p.flip().scale(0.74, 0.74, 64, 116).rot(-16, 64, 116).move(17, 0))
     + [stroke(line((22, 26), (14, 18)), 'a', 4.4), stroke(line((106, 26), (114, 18)), 'a', 4.4), stroke(line((64, 12), (64, 3)), 'a', 4.4)],
     p='skin', s='blue', a='orange')
