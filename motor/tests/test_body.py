"""Eyes for the AI (studio/body.py): regions, gestures, free space and the largest free rectangle, on synthetic
landmarks (no model, no video)."""
import numpy as np

from studio import body


def _person(cx=0.5, top=0.45):
    """33 pose points of a person facing the camera, head at `top` (fractions of a 9:16 frame)."""
    P = [[cx, top + 0.05, 0.99]] * 33
    P = [list(p) for p in P]
    pts = {
        body.NOSE: (cx, top + 0.06), 1: (cx - 0.02, top + 0.04), body.L_EYE: (cx - 0.03, top + 0.04), 3: (cx - 0.04, top + 0.04),
        4: (cx + 0.02, top + 0.04), body.R_EYE: (cx + 0.03, top + 0.04), 6: (cx + 0.04, top + 0.04),
        body.L_EAR: (cx - 0.07, top + 0.05), body.R_EAR: (cx + 0.07, top + 0.05), body.M_L: (cx - 0.02, top + 0.08), body.M_R: (cx + 0.02, top + 0.08),
        body.L_SH: (cx + 0.18, top + 0.16), body.R_SH: (cx - 0.18, top + 0.16), body.L_EL: (cx + 0.22, top + 0.3), body.R_EL: (cx - 0.22, top + 0.3),
        body.L_WR: (cx + 0.15, top + 0.4), body.R_WR: (cx - 0.15, top + 0.4), body.L_HIP: (cx + 0.12, top + 0.45), body.R_HIP: (cx - 0.12, top + 0.45),
    }
    for k, (x, y) in pts.items():
        P[k] = [x, y, 0.99]
    for k in range(25, 33):
        P[k] = [cx, 1.2, 0.1]  # legs out of frame
    return P


def _hand(kind, at=(0.3, 0.7)):
    """21 hand points: 'point' (index out, others curled) or 'open' (all out)."""
    x, y = at
    p = [[x, y]] * 21
    p = [list(q) for q in p]
    p[0] = [x, y + 0.05]
    for n, (mcp, pip, dip, tip) in enumerate([(5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)]):
        fx = x - 0.015 + n * 0.01
        out = kind == 'open' or (kind == 'point' and n == 0)
        p[mcp] = [fx, y]
        p[pip] = [fx, y - 0.015]
        p[dip] = [fx, y - (0.03 if out else 0.008)]
        p[tip] = [fx, y - (0.045 if out else 0.0)]
    for k in (1, 2, 3, 4):
        p[k] = [x - 0.03, y + 0.02]
    return {'s': 'R', 'p': p}


def _cache(frames, W=1080, H=1920, n=300, fps=30.0):
    rows = round(body.COLS * H / W)
    return {'version': body.VERSION, 'W': W, 'H': H, 'fps': fps, 'n': n, 'step': body.STEP, 'rows': rows,
            'frames': {str(i): f for i, f in enumerate(frames)}}


def _mask_hex(rows, box):
    m = np.zeros((rows, body.COLS), bool)
    x0, y0, x1, y1 = box
    m[int(y0 * rows):int(y1 * rows), int(x0 * body.COLS):int(x1 * body.COLS)] = True
    return body.pack_mask(m)


def test_mask_round_trip():
    rows = 64
    m = np.random.default_rng(1).random((rows, body.COLS)) > 0.5
    assert (body.unpack_mask(body.pack_mask(m), rows) == m).all()
    assert not body.unpack_mask('', rows).any()


def test_max_rect():
    occ = np.ones((10, 12), bool)
    occ[2:6, 3:11] = False
    area, r0, c0, r1, c1 = body._max_rect(occ)
    assert (area, r0, c0, r1, c1) == (32, 2, 3, 6, 11)
    assert body._max_rect(np.ones((4, 4), bool)) is None


def test_regions_protect_face_head_chest_hands():
    fr = {'p': [_person()], 'h': [_hand('open')], 'm': ''}
    kinds = {r['kind'] for r in body.regions(fr, 16 / 9)}
    assert {'face', 'head', 'chest', 'hand', 'person'} <= kinds
    face = next(r['box'] for r in body.regions(fr, 16 / 9) if r['kind'] == 'face')
    head = next(r['box'] for r in body.regions(fr, 16 / 9) if r['kind'] == 'head')
    assert head[1] < face[1] and head[3] >= face[3] - 1e-6  # the head goes above the face (hair, a helmet)


def test_gestures():
    aspect = 16 / 9
    g = body.gestures({'p': [], 'h': [_hand('point')]}, aspect)
    assert g and g[0]['kind'] == 'point' and g[0]['direction'] == 'up'
    g = body.gestures({'p': [], 'h': [_hand('open')]}, aspect)
    assert g and g[0]['kind'] == 'open_palm'
    # a hand above the shoulders is a raised hand
    g = body.gestures({'p': [_person(top=0.45)], 'h': [_hand('open', at=(0.3, 0.4))]}, aspect)
    assert g[0].get('raised')


def test_find_space_keeps_clear_of_the_person_for_the_whole_range():
    rows = 64
    # the person sits low and to the right; the head moves a little over the range
    frames = []
    for k in range(10):
        P = _person(cx=0.62 + k * 0.005, top=0.45)
        frames.append({'p': [P], 'h': [], 'm': _mask_hex(rows, (0.4, 0.45, 0.9, 1.0))})
    d = _cache(frames)
    res = body.find_space(d, 0, 1.8, 600, 200)
    assert res['fits'] and res['candidates']
    best = res['candidates'][0]
    # top band, above the head: the box ends before the person's mask starts (0.45 of 1920)
    assert best['y'] + best['h'] <= 0.45 * 1920
    assert 0 <= best['x'] and best['x'] + best['w'] <= 1080
    assert best['where'] in ('above the head', 'top band')
    # a graphic bigger than any free area does not fit, with a hint
    big = body.find_space(d, 0, 1.8, 1000, 1500)
    assert not big['fits'] and 'smaller' in big['why']


def test_platform_zones_block_the_interface():
    rows = 64
    d = _cache([{'p': [], 'h': [], 'm': ''}])
    free = body.find_space(d, 0, 0, 700, 150)
    assert free['fits'] and free['candidates'][0]['y'] < 220   # nothing on screen: the very top is best
    tik = body.find_space(d, 0, 0, 700, 150, platform='tiktok')
    assert tik['fits'] and tik['candidates'][0]['y'] >= 220     # TikTok's top bar is kept clear
    assert body.platform_zones('tiktok', 1920, 1080) == []        # 16:9 has no app interface zones


def test_zones_and_summary():
    rows = 64
    frames = [{'p': [_person(cx=0.5, top=0.5)], 'h': [_hand('point', at=(0.3, 0.75))], 'm': _mask_hex(rows, (0.25, 0.5, 0.75, 1.0))} for _ in range(6)]
    d = _cache(frames)
    z = body.zones(d, 0, 1.0)['zones']
    assert z and z[0]['share'] > 0.2
    s = body.summary(d, 0, 1.0)
    assert s['hands_visible'] == 1.0 and s['moves'] == 'little'
    assert s['gestures'] and s['gestures'][0]['kind'] == 'point'
    # one gesture held over several samples is reported once
    assert len(s['gestures']) == 1
