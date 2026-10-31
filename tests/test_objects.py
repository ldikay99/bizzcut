"""Objects and depth (studio/objects.py, studio/depth.py, studio/effects_objects.py): masks between key frames,
find_space protection, the effects on synthetic masks, the render order, depth ranges and mixing; with the model
installed, a real track of a moving square."""
import json

import cv2
import numpy as np
import pytest

from studio import objects as OB
from studio import depth as DP
from studio.common import fx, workdir


def _video(path, n=60, W=96, H=160, fps=30, square=None):
    """A small CFR video; square=(x0, y0, size, dx per frame, colour) draws a moving square on a grey ground."""
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*'mp4v'), fps, (W, H))
    for i in range(n):
        f = np.full((H, W, 3), 90, np.uint8)
        f[:, :, 0] = 70 + (np.arange(W) % 20)[None, :]
        if square:
            x0, y0, s, dx, col = square
            x = int(x0 + dx * i)
            f[y0:y0 + s, x:x + s] = col
        vw.write(f)
    vw.release()
    return path


def _store(video, oid='box', keys=(0, 10, 20), x0=0.2, dx=0.2, size=0.2, protect=True):
    """A synthetic track: a square that moves right by dx (fraction) between consecutive keys."""
    d = OB.load_index(video)
    sw, sh = d['store']
    masks, boxes = [], []
    for j, _ in enumerate(keys):
        m = np.zeros((sh, sw), np.uint8)
        a = x0 + dx * j
        m[int(0.4 * sh):int((0.4 + size) * sh), int(a * sw):int((a + size) * sw)] = 255
        masks.append(m)
        boxes.append(OB._box(m))
    np.savez_compressed(OB.folder(video) / f'{oid}.npz', keys=np.array(keys, np.int32), masks=np.stack(masks),
                        boxes=np.array(boxes, np.float32), logits=np.ones(len(keys), np.float32))
    d['objects'][oid] = {'label': oid, 't': 0, 'point': [1, 1], 'from': keys[0] / d['fps'], 'to': keys[-1] / d['fps'],
                         'stride': 10, 'keys': len(keys), 'colour': '#22d3ee', 'protect': protect, 'seen': 1.0}
    OB.save_index(video, d)
    return d


def test_blend_at_between_keys_and_outside():
    keys = np.array([0, 10, 20])
    boxes = np.array([[0.1, 0.1, 0.2, 0.2], [0.3, 0.1, 0.4, 0.2], [-1, -1, -1, -1]], np.float32)
    assert OB.blend_at(keys, boxes, 0) == (0, 0, 0.0, (0.0, 0.0))
    ka, kb, w, d = OB.blend_at(keys, boxes, 5)
    assert (ka, kb) == (0, 1) and w == pytest.approx(0.5) and d[0] == pytest.approx(0.2, abs=1e-6) and d[1] == pytest.approx(0.0, abs=1e-6)
    assert OB.blend_at(keys, boxes, 15)[3] == (0.0, 0.0)          # a key without the object: no move
    assert OB.blend_at(keys, boxes, 21) is None and OB.blend_at(keys, boxes, -1) is None


def test_mask_at_moves_along_the_box_path(tmp_path):
    v = _video(tmp_path / 'cut.mp4')
    d = _store(v)
    W, H = 96, 160
    a = OB.mask_at(v, 'box', 0, W, H, d)
    mid = OB.mask_at(v, 'box', 5, W, H, d)
    b = OB.mask_at(v, 'box', 10, W, H, d)
    cx = lambda m: float((m * np.arange(W)[None, :]).sum() / m.sum()) / W
    assert cx(a) == pytest.approx(0.3, abs=0.02) and cx(b) == pytest.approx(0.5, abs=0.02)
    assert cx(mid) == pytest.approx(0.4, abs=0.02)                # moved halfway, not a double exposure
    assert mid.max() > 0.95                                       # both keys agree at the moved place
    assert OB.mask_at(v, 'box', 40, W, H, d) is None
    assert OB.mask_at(v, 'nope', 5, W, H, d) is None


def test_stale_after_the_cut_changes(tmp_path):
    v = _video(tmp_path / 'cut.mp4')
    _store(v)
    _video(v, n=50)                                               # the cut was made again
    d = OB.load_index(v)
    assert d['objects']['box']['stale'] is True
    assert OB.mask_at(v, 'box', 5, 96, 160, d) is None
    items = OB.listing(d)
    assert 'track it again' in items[0]['stale']


def test_occupancy_protects_tracked_objects(tmp_path):
    v = _video(tmp_path / 'cut.mp4')
    _store(v)
    occ = OB.occupancy(v, [0.0], 36, 64)
    ys, xs = np.nonzero(occ)
    assert len(xs) and xs.min() >= 6 and xs.max() <= 15 and ys.min() >= 24 and ys.max() <= 40
    _store(v, protect=False)
    assert not OB.occupancy(v, [0.0], 36, 64).any()
    assert not OB.occupancy(tmp_path / 'other.mp4', [0.0], 36, 64).any()


def test_body_find_space_skips_a_tracked_object(tmp_path):
    from studio import body
    v = _video(tmp_path / 'cut.mp4')
    _store(v, x0=0.0, dx=0.0, size=0.6)
    rows = round(body.COLS * 160 / 96)
    d = {'version': body.VERSION, 'W': 96, 'H': 160, 'fps': 30.0, 'n': 60, 'step': body.STEP, 'rows': rows,
         'frames': {'0': {'p': [], 'h': [], 'm': ''}}, '_video': str(v)}
    occ = body.occupancy(d, [0])
    assert occ[int(0.5 * rows), 5] and not occ[int(0.1 * rows), 5]


def _ctx(v, i, W=96, H=160):
    F = fx()
    c = F.Ctx(); c.W, c.H = W, H
    rng = np.random.default_rng(0)
    c.img = rng.random((H, W, 3)).astype(np.float32)
    c.m = np.zeros((H, W), np.float32)
    c.src, c.frame, c.t, c.lt, c.reframe, c.warnings = str(v), i, i / 30, 0.5, None, []
    return c


def _run(name, c, **o):
    F = fx()
    from studio import effects_objects  # noqa: F401
    e = F.Fx({'fx': name, 'start': 0, 'end': 1, **o}, 30)
    F.EFFECTS[name][0](c, e)
    return c


def test_object_effects_touch_only_the_object(tmp_path):
    v = _video(tmp_path / 'cut.mp4')
    _store(v)
    for mode in ('blur', 'pixelate', 'fill'):
        c = _ctx(v, 0); before = c.img.copy()
        _run('object-hide', c, object='box', mode=mode, grow=0)
        diff = np.abs(c.img - before).max(2)
        assert diff[70:90, 22:36].mean() > 0.05, mode                     # inside the square
        assert diff[5, 5] < 1e-4 and diff[150, 90] < 1e-4, mode           # far from it
    c = _ctx(v, 0)
    _run('object-front', c, object='box')
    assert c.m[int(0.5 * 160), int(0.3 * 96)] > 0.99 and c.m[5, 5] == 0
    c = _ctx(v, 0); before = c.img.copy()
    _run('object-outline', c, object='box', glow=0, tint=0, width=40)
    diff = np.abs(c.img - before).max(2)
    assert diff[5, 5] < 1e-4 and diff[int(0.5 * 160), int(0.3 * 96)] < 1e-4   # only the ring around it
    assert diff[int(0.5 * 160), int(0.2 * 96) - 2] > 0.05
    c = _ctx(v, 0)
    _run('object-hide', c, object='')                                  # no object: nothing drawn, a warning
    assert c.warnings and 'track_object' in c.warnings[0]['object']


def test_object_and_depth_effects_render_first(tmp_path):
    from studio import render
    plan = render.load_plan({'effects': [
        {'fx': 'punch-in', 'start': 0, 'end': 2, 'track': 'camera'},
        {'fx': 'text', 'start': 0, 'end': 2, 'text': 'hi', 'behind': 1, 'track': 'text'},
        {'fx': 'object-front', 'start': 0, 'end': 2, 'object': 'box', 'track': 'overlay-2'},
        {'fx': 'depth-front', 'start': 0, 'end': 2, 'track': 'overlay'},
    ]})
    names = [d['fx'] for d in plan]
    assert names.index('object-front') < names.index('punch-in') and names.index('depth-front') < names.index('punch-in')
    v = _video(tmp_path / 'cut.mp4')
    _store(v)
    OB.stamp(plan, v)
    assert [d for d in plan if d['fx'] == 'object-front'][0]['_obj'] > 0


def test_atlas_round_trip(tmp_path):
    import gzip, struct
    v = _video(tmp_path / 'cut.mp4')
    d = _store(v)
    raw = gzip.decompress(OB.atlas(v, d, 'box'))
    assert raw[:4] == b'RSO1'
    k, sw, sh = struct.unpack('<III', raw[4:16])
    assert (k, sw, sh) == (3, *d['store'])
    keys = np.frombuffer(raw[16:16 + 4 * k], '<i4')
    assert keys.tolist() == [0, 10, 20]
    assert len(raw) == 16 + k * 4 + k * 16 + k * sw * sh


# ---------------------------------------------------------------------------------------------------------- depth

def _depth_cache(video, maps, shots, p):
    d = DP.load(video)
    for i, (m, s, pp) in enumerate(zip(maps, shots, p)):
        cv2.imwrite(str(DP.folder(video) / f's{i:06d}.png'), m)
        d['samples'][str(i)] = {'f': int(round(i * d['step'] * d['fps'])), 'p': list(pp), 's': s, 'person': 0.8}
    DP.save(video, d)
    return d


def test_depth_ranges_follow_the_shot(tmp_path):
    v = _video(tmp_path / 'cut.mp4', n=90)
    sw, sh = DP.store_size(96, 160)
    grad = np.tile(np.linspace(0, 255, sw).astype(np.uint8), (sh, 1))
    d = _depth_cache(v, [grad] * 4, [0, 0, 0, 1], [(0.0, 1.0), (0.0, 1.2), (0.0, 1.0), (5.0, 9.0)])
    corr = DP.corrections(d)
    assert corr[1][0] > 1.15                                    # the wider sample is stretched to its neighbours' range
    assert corr[3] == pytest.approx((1.0, 0.0))                # alone in its shot: unchanged
    shot = lambda f: 0 if f < 45 else 1
    assert DP.blend_at(d, 22, shot)[:2] == (1, 2)               # 0.73 s: between samples 1 and 2
    assert DP.blend_at(d, 46, shot)[:2] == (3, 3)               # across the cut: only its own shot
    n, p = DP.nearness_at(v, d, 22, 96, 160, shot, corr)
    assert n.shape == (160, 96) and n[:, -1].mean() > n[:, 0].mean() and p is not None


def test_depth_effects(tmp_path):
    v = _video(tmp_path / 'cut.mp4', n=90)
    sw, sh = DP.store_size(96, 160)
    near_right = np.zeros((sh, sw), np.uint8); near_right[:, sw // 2:] = 255
    _depth_cache(v, [near_right] * 3, [0, 0, 0], [(0.0, 1.0)] * 3)
    c = _ctx(v, 10); c.shot_at = lambda f: 0
    _run('depth-front', c, plane=0.5)
    assert c.m[80, 90] > 0.99 and c.m[80, 5] < 0.01
    c = _ctx(v, 10); c.shot_at = lambda f: 0; before = c.img.copy()
    _run('depth-focus', c, focus=1.0, range=0.1, person=False)
    diff = np.abs(c.img - before).max(2)
    assert diff[80, 5] > 0.05 and diff[80, 90] < 1e-4        # the far half blurs, the near half stays sharp


def test_photo_depth_moves_near_more_than_far(tmp_path):
    v = _video(tmp_path / 'cut.mp4')
    img = np.full((200, 120, 3), 128, np.uint8); img[:, :, 1] = np.arange(120)[None, :].astype(np.uint8) * 2
    cv2.imwrite(str(tmp_path / 'photo.png'), img)
    cache = workdir(v) / 'depth' / 'stills'
    cache.mkdir(parents=True, exist_ok=True)
    import hashlib
    key = hashlib.sha1((tmp_path / 'photo.png').read_bytes()).hexdigest()[:16]
    m = np.zeros((512, 307), np.uint8); m[:, 154:] = 255                 # right half near (no model needed)
    cv2.imwrite(str(cache / f'{key}.png'), m)
    c = _ctx(v, 0)
    _run('photo-depth', c, src=str(tmp_path / 'photo.png'), move='right', amount=1.0)
    assert c.m.max() == 0 and np.isfinite(c.img).all()


@pytest.mark.skipif(not OB.installed(), reason='object model not installed (tools/fetch_models.py --group objects)')
def test_track_a_moving_square(tmp_path):
    v = _video(tmp_path / 'cut.mp4', n=45, W=160, H=288, square=(20, 120, 40, 1.5, (20, 30, 230)))
    href = 1080 * 288 / 160
    res = OB.track(v, 0.5, point=[(20 + 22 + 20) / 160 * 1080, (120 + 20) / 288 * href], label='Red box', rate=4, log=lambda *a: None)
    assert res['object'] == 'red-box' and res['keys'] >= 5 and res['visible'] > 0.8
    keys, masks, boxes, _ = OB.load_track(v, 'red-box')
    first, last = boxes[0], boxes[-1]
    assert last[0] > first[0] + 0.2                              # it followed the square to the right
    assert json.loads((OB.folder(v) / 'index.json').read_text())['objects']['red-box']['protect'] is True
