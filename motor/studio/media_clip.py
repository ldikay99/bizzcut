"""Media clips: another video, image or audio file of the project placed on the timeline (docs/CONTRACT.md "Media clips").

A media clip is the `media` effect on a Video row (`track` "video-2", "video-3" ...; docs/CONTRACT.md "Rows": video rows
draw after the camera and grade rows and under the graphics, a row with a higher `order` on top). It shows
`src` from `in` (seconds of the file at the clip start) at `speed`, inside a box on the frame:

  box        x, y (centre) and w, h (size), fractions of the frame; or `layout` = full | pip-br | pip-bl | pip-tr |
             pip-tl | top | bottom | left | right, which computes the box from the picture's aspect (custom = the box)
  fit        cover (fills the box, cropping the overflow) | contain (the whole picture inside the box)
  crop_*     fractions of the file cut from each side before fitting
  look       radius (fraction of the short side), border (px at 1080 wide) + border_color, shadow (0-1), bg (colour
             behind a contained picture), and the generic opacity / fade_in / fade_out / keyframes
  angle      degrees, counter-clockwise (like stickers): the whole shape (picture, corners, border) turns about the
             box centre; the shadow stays below it. A turned clip never clears the person matte.
  push       split layouts (top / bottom / left / right): the main video is framed on the person in the other half
             (studio.pushframe; frame_x / frame_y / frame_zoom adjust it); layout top + pop_out = 1: the top of the
             head rises pop_height over the clip (studio.pushframe pop-out)
  sound      volume (dB), mute, match (level the clip's sound to the voice first), fades follow fade_in / fade_out
  sync       1 = the clip follows the edit like the main video: file time = source time of the edit + offset (a second
             camera of the same moment cut along with the main one; jump cuts stay in sync)

The live preview draws exactly the same thing (web/src/preview/fx/media.ts, geometry in web/src/model/mediaClip.ts):
a frame of the file is the last one whose timestamp is <= the file time (what a browser shows at that currentTime).
"""
import math, os
from pathlib import Path

import cv2
import numpy as np

from . import pushframe as PF
from .common import fx

F = fx()
NAME = 'media'
IMAGE_EXT = ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp')
AUDIO_EXT = ('.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wma')
VIDEO_EXT = ('.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.mts', '.m2ts', '.ts', '.3gp', '.flv', '.wmv', '.mpg', '.mpeg', '.ogv', '.gif')
MEDIA_EXT = VIDEO_EXT + IMAGE_EXT + AUDIO_EXT                 # what a media clip can show / play
LAYOUTS = ('custom', 'full', 'pip-br', 'pip-bl', 'pip-tr', 'pip-tl', 'top', 'bottom', 'left', 'right')
SPLITS = ('top', 'bottom', 'left', 'right')
EPS_T = 5e-4          # frame choice tolerance: the frame shown at t is the last one with pts <= t + EPS_T


def on(v, d=False):
    if v is None or v == '': return d
    return str(v).strip().lower() in ('1', 'true', 'yes', 'on')


def num(v, d):
    try: return d if v is None or v == '' else float(v)
    except (TypeError, ValueError): return d


def rnd(x):
    """round half up (the same in the live preview: Math.round)"""
    return int(math.floor(x + 0.5))


def kind_of(path):
    ext = os.path.splitext(str(path or ''))[1].lower()
    return 'image' if ext in IMAGE_EXT else 'audio' if ext in AUDIO_EXT else 'video'


# ---------- geometry (mirrored by web/src/model/mediaClip.ts) ----------
def crop_of(o):
    """(l, t, r, b) fractions, each 0-0.95, opposite sides together <= 0.95"""
    l, t, r, b = (max(0.0, min(0.95, num(o.get(k), 0.0))) for k in ('crop_l', 'crop_t', 'crop_r', 'crop_b'))
    if l + r > 0.95: s = 0.95 / (l + r); l, r = l * s, r * s
    if t + b > 0.95: s = 0.95 / (t + b); t, b = t * s, b * s
    return l, t, r, b


def layout_box(layout, W, H, aw, ah):
    """(cx, cy, w, h) fractions of a layout for a picture of aw x ah px (after crop) on a W x H frame."""
    a = max(1e-3, aw / max(1e-3, ah)); portrait = W < H
    if layout in ('top', 'bottom'): return 0.5, 0.25 if layout == 'top' else 0.75, 1.0, 0.5
    if layout in ('left', 'right'): return 0.25 if layout == 'left' else 0.75, 0.5, 0.5, 1.0
    if layout.startswith('pip-'):
        pw = (0.36 if portrait else 0.26) * W; ph = pw / a
        if ph > 0.42 * H: ph = 0.42 * H; pw = ph * a
        m = 0.045 * min(W, H)
        top, bottom = (0.08 * H, 0.80 * H) if portrait else (m, H - m)
        x0 = m if layout.endswith('l') else W - m - pw
        y0 = top if layout[4] == 't' else bottom - ph
        return (x0 + pw / 2) / W, (y0 + ph / 2) / H, pw / W, ph / H
    return 0.5, 0.5, 1.0, 1.0


def box_of(o, W, H, aw, ah):
    """(cx, cy, w, h) of the clip: its layout's box, or x / y / w / h (custom)"""
    lay = str(o.get('layout') or 'custom')
    if lay != 'custom' and lay in LAYOUTS: return layout_box(lay, W, H, aw, ah)
    return num(o.get('x'), 0.5), num(o.get('y'), 0.5), max(0.01, num(o.get('w'), 1.0)), max(0.01, num(o.get('h'), 1.0))


def geometry(o, W, H, iw, ih):
    """Everything about where the picture goes, in engine px:
    box  [x0, y0, x1, y1] (ints)          rect [x0, y0, x1, y1] where the picture is drawn (box for cover)
    win  [u0, v0, u1, v1] source px the rect shows    R = the shape that gets corners / border / shadow (box when a bg
    colour shows, else rect), r radius, bw border width (px), cover: rect == box."""
    l, t, r, b = crop_of(o)
    sx0, sy0, sw, sh = l * iw, t * ih, iw * (1 - l - r), ih * (1 - t - b)
    cx, cy, w, h = box_of(o, W, H, sw, sh)
    bx0, by0, bx1, by1 = rnd((cx - w / 2) * W), rnd((cy - h / 2) * H), rnd((cx + w / 2) * W), rnd((cy + h / 2) * H)
    bx1, by1 = max(bx1, bx0 + 1), max(by1, by0 + 1)
    bw_, bh_ = bx1 - bx0, by1 - by0
    if str(o.get('fit') or 'cover') == 'contain':
        k = min(bw_ / sw, bh_ / sh); pw, ph = max(1, rnd(sw * k)), max(1, rnd(sh * k))
        rx0, ry0 = bx0 + rnd((bw_ - pw) / 2), by0 + rnd((bh_ - ph) / 2); rect = [rx0, ry0, rx0 + pw, ry0 + ph]
        win = [sx0, sy0, sx0 + sw, sy0 + sh]
    else:
        k = max(bw_ / sw, bh_ / sh); vw, vh = bw_ / k, bh_ / k
        u0, v0 = sx0 + (sw - vw) / 2, sy0 + (sh - vh) / 2
        rect = [bx0, by0, bx1, by1]; win = [u0, v0, u0 + vw, v0 + vh]
    bg = F.rgba(o.get('bg'), (0, 0, 0, 0))
    R = [bx0, by0, bx1, by1] if bg[3] > 0 else rect
    rw, rh = R[2] - R[0], R[3] - R[1]
    rad = max(0.0, min(0.5, num(o.get('radius'), 0.0))) * min(rw, rh)
    bwid = max(0.0, min(80.0, num(o.get('border'), 0.0))) * W / 1080
    return {'box': [bx0, by0, bx1, by1], 'rect': rect, 'win': win, 'R': R, 'r': min(rad, rw / 2, rh / 2), 'bw': bwid, 'bg': bg,
            'angle': angle_of(o), 'c': ((bx0 + bx1) / 2, (by0 + by1) / 2)}


def angle_of(o):
    """the clip's turn in degrees (counter-clockwise), wrapped to -180..180; 0 when it is too small to see"""
    a = num(o.get('angle'), 0.0)
    if not math.isfinite(a): return 0.0
    a = (a + 180.0) % 360.0 - 180.0
    return 0.0 if abs(a) < 1e-3 else a


def to_local(px, py, g):
    """frame px -> the unturned shape's px (inverse of the turn about g['c']); arrays or numbers"""
    th = math.radians(g['angle']); co, si = math.cos(th), math.sin(th); cx, cy = g['c']
    dx, dy = px - cx, py - cy
    return cx + dx * co - dy * si, cy + dx * si + dy * co


def turned_corners(R, g):
    """the corners of rect R turned with the clip (frame px): top-left, top-right, bottom-right, bottom-left"""
    th = math.radians(g['angle']); co, si = math.cos(th), math.sin(th); cx, cy = g['c']
    pts = [(R[0], R[1]), (R[2], R[1]), (R[2], R[3]), (R[0], R[3])]
    return [(cx + (x - cx) * co + (y - cy) * si, cy - (x - cx) * si + (y - cy) * co) for x, y in pts]


def shadow_params(o, W):
    """(alpha, blur px, offset y px) of the drop shadow"""
    s = max(0.0, min(1.0, num(o.get('shadow'), 0.0)))
    return s * 0.6, 0.03 * W, 0.012 * W


def sd_rrect(px, py, R, r):
    """signed distance (px) of pixel centres (px, py arrays, continuous coords) to the rounded rect R with radius r"""
    hx, hy = (R[2] - R[0]) / 2, (R[3] - R[1]) / 2; cx, cy = R[0] + hx, R[1] + hy
    qx = np.abs(px - cx) - (hx - r); qy = np.abs(py - cy) - (hy - r)
    out = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    return out.astype(np.float32)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)


def push_area(o, W, H):
    """the rect (px) the main picture is framed into in a split layout with push (the other half), else None; the
    person is framed inside it like the other push layouts (studio.pushframe: steady, chin kept, frame_x / frame_y /
    frame_zoom)"""
    lay = str(o.get('layout') or 'custom')
    if lay not in SPLITS or not on(o.get('push'), True): return None
    return {'top': (0, H / 2, W, H), 'bottom': (0, 0, W, H / 2), 'left': (W / 2, 0, W, H), 'right': (0, 0, W / 2, H)}[lay]


def shape_opaque(g, o, pic_opaque):
    """the clip's shape hides what is under it completely (square corners, an opaque picture or background, and an
    opaque border if any) - only then does it change the person matte"""
    if g['r'] >= 0.5: return False
    if g['bw'] > 0 and F.rgba(o.get('border_color'), (255, 255, 255, 255))[3] < 255: return False
    return g['bg'][3] >= 255 or (g['R'] == g['rect'] and pic_opaque)


def matte_clip(R, W, H, opaque):
    """what the clip does to the person matte: 'all' (covers the frame), (axis, lo, hi) the band of the frame that
    keeps it (a full-width / full-height opaque shape), or None (a picture-in-picture leaves it alone)"""
    if not opaque: return None
    x0, y0, x1, y1 = R
    if x0 <= 0 and y0 <= 0 and x1 >= W and y1 >= H: return 'all'
    if x0 <= 0 and x1 >= W:
        if y0 <= 0: return ('y', y1, H)
        if y1 >= H: return ('y', 0, y0)
    if y0 <= 0 and y1 >= H:
        if x0 <= 0: return ('x', x1, W)
        if x1 >= W: return ('x', 0, x0)
    return None


# ---------- time ----------
def source_at(tl, t):
    """source time shown at edit time t (cut.timeline.json segments); t itself without a timeline"""
    segs = (tl or {}).get('segments') or []
    if not segs: return t
    for s in segs:
        if t < s['out_end']: return s['src_start'] + max(0.0, t - s['out_start'])
    s = segs[-1]; return s['src_start'] + (t - s['out_start'])


def file_time(o, lt, t, tl=None):
    """time in the file at clip-local time lt (edit time t): in + lt * speed, or source time + offset when synced"""
    if on(o.get('sync')): return source_at(tl or o.get('_tl'), t) + num(o.get('offset'), 0.0)
    return num(o.get('in'), 0.0) + lt * max(0.05, num(o.get('speed'), 1.0))


def timeline_of(video):
    """the cut's timeline (cut.timeline.json next to cut.mp4), or None"""
    import json
    p = Path(str(video)).with_suffix('.timeline.json')
    try: return json.loads(p.read_text(encoding='utf-8'))
    except (OSError, ValueError): return None


def attach(plan, video):
    """Before a render: synced media clips get the edit -> source map (`_tl`, segments only), every media clip the stamp
    of its file (`_sig`: re-rendered when the file is replaced under the same name). In place; returns the plan."""
    from .common import signature
    tl = None
    for d in plan:
        if d.get('fx') != NAME: continue
        src = str(d.get('src') or '')
        try: d['_sig'] = signature(src) if os.path.isfile(src) else 'missing'
        except OSError: d['_sig'] = 'missing'
        if on(d.get('sync')):
            tl = tl if tl is not None else (timeline_of(video) or {})
            d['_tl'] = {'segments': [{k: s[k] for k in ('src_start', 'src_end', 'out_start', 'out_end')} for s in tl.get('segments') or []]}
    return plan


def needs_track(d):
    """does a clip need the person track (matte / face) on its frames? media clips only for split + push"""
    if d.get('fx') != NAME: return True
    return str(d.get('layout') or '') in SPLITS and on(d.get('push'), True)


# ---------- reading the file ----------
class VideoReader:
    """Frames of a video by time: the last frame whose timestamp is <= t (what a browser shows at currentTime t), with
    the display rotation applied. Sequential reads decode forward; jumps seek to the keyframe before."""
    def __init__(self, path):
        import av
        self.av = av; self.path = str(path)
        self.c = av.open(self.path); self.s = self.c.streams.video[0]; self.s.thread_type = 'AUTO'
        st = self.c.start_time
        self.t0 = (st / 1e6) if st is not None else float(self.s.start_time * self.s.time_base) if self.s.start_time is not None else 0.0
        from .common import probe
        try: self.rot = int(probe(self.path).get('rotation') or 0)
        except Exception: self.rot = 0
        self.it = None; self.cur = None; self.nxt = None
        self.dur = float(self.c.duration / 1e6) if self.c.duration else None

    def _seek(self, t):
        self.c.seek(max(0, int((t + self.t0 - 1.0) * 1e6)), backward=True, any_frame=False)
        self.it = self.c.decode(self.s); self.cur = None; self.nxt = None

    def _next(self):
        try: return next(self.it)
        except StopIteration: return None
        except Exception: return None                                     # a damaged tail: hold the last good frame

    def _time(self, f):
        return (float(f.pts * f.time_base) if f.pts is not None else 0.0) - self.t0

    def get(self, t):
        """RGB uint8 frame shown at file time t (None past the end of a broken file)"""
        if self.cur is None or t < self._time(self.cur) - 1e-6 or t > self._time(self.cur) + 2.0: self._seek(t)
        while True:
            if self.nxt is None: self.nxt = self._next()
            if self.nxt is None: break                                      # end: hold the last frame
            if self._time(self.nxt) <= t + EPS_T or self.cur is None:
                self.cur = self.nxt; self.nxt = None
                if self._time(self.cur) > t + EPS_T: break                  # first frame after a seek past t
            else: break
        if self.cur is None: return None
        key = (self.cur.pts, 'rgb')
        if getattr(self, '_key', None) != key:
            f = self.cur                                                  # the stream's own matrix; untagged = BT.709, as browsers do
            cs = {1: 'ITU709', 4: 'FCC', 5: 'ITU601', 6: 'ITU601', 7: 'SMPTE240M'}.get(int(f.colorspace or 2), 'ITU709')
            try: img = f.reformat(format='rgb24', src_colorspace=cs, src_color_range=f.color_range).to_ndarray()
            except TypeError: img = f.reformat(format='rgb24', src_colorspace=cs).to_ndarray()
            if self.rot == 90: img = np.ascontiguousarray(np.rot90(img, 1))       # ffprobe rotation: counter-clockwise display
            elif self.rot == 180: img = np.ascontiguousarray(img[::-1, ::-1])
            elif self.rot == 270: img = np.ascontiguousarray(np.rot90(img, 3))
            self._img, self._key = img, key
        return self._img

    def close(self):
        try: self.c.close()
        except Exception: pass


def read_image(path):
    """RGBA uint8 of an image file with its EXIF orientation applied (as browsers show it), or None"""
    try:
        from PIL import Image, ImageOps
        im = ImageOps.exif_transpose(Image.open(path)); return np.asarray(im.convert('RGBA'))
    except Exception:
        return None


# ---------- drawing ----------
def _masks(g, W, H, sh):
    """per-pixel coverage over the clip's bounding box: cov (shape), ci (inside the border), inPic, shadow; cached"""
    R, r, bw = g['R'], g['r'], g['bw']
    pad = int(math.ceil(sh[1] + sh[2] + 2)) if sh[0] > 0 else 1
    X0, Y0 = max(0, R[0] - pad), max(0, R[1] - pad); X1, Y1 = min(W, R[2] + pad), min(H, R[3] + pad)
    if X1 <= X0 or Y1 <= Y0: return None
    py, px = np.mgrid[Y0:Y1, X0:X1].astype(np.float32); px += 0.5; py += 0.5
    d = sd_rrect(px, py, R, r)
    cov = np.clip(0.5 - d, 0, 1); ci = np.clip(0.5 - (d + bw), 0, 1) if bw > 0 else cov
    rc = g['rect']
    inpic = ((px >= rc[0]) & (px < rc[2]) & (py >= rc[1]) & (py < rc[3])).astype(np.float32)
    S = None
    if sh[0] > 0:
        ds = sd_rrect(px, py - sh[2], R, r)
        S = (sh[0] * (1 - smoothstep(-sh[1], sh[1], ds))).astype(np.float32)
    return {'bbox': (X0, Y0, X1, Y1), 'cov': cov, 'ci': ci, 'inpic': inpic, 'S': S}


def _picture(img, g, vis):
    """pixels vis = [x0, y0, x1, y1] (inside the rect) of the source window resampled into the rect (area-shrunk first
    when the source is much bigger), RGB(A) float 0-1"""
    rx0, ry0, rx1, ry1 = g['rect']; rw, rh = rx1 - rx0, ry1 - ry0
    u0, v0, u1, v1 = g['win']; h, w = img.shape[:2]
    sx, sy = (u1 - u0) / rw, (v1 - v0) / rh
    f = min(sx, sy)
    if f > 1.5:                                                            # GPU: mipmaps (trilinear); here: area filter
        nw, nh = max(1, rnd(w / f)), max(1, rnd(h / f))
        img = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA)
        kx, ky = nw / w, nh / h; u0, u1, v0, v1 = u0 * kx, u1 * kx, v0 * ky, v1 * ky; sx, sy = sx * kx, sy * ky
    ox, oy = vis[0] - rx0, vis[1] - ry0                                   # source px = u0 + (x + 0.5) * sx - 0.5
    M = np.float32([[sx, 0, u0 + (ox + 0.5) * sx - 0.5], [0, sy, v0 + (oy + 0.5) * sy - 0.5]])
    out = cv2.warpAffine(img, M, (vis[2] - vis[0], vis[3] - vis[1]), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return out.astype(np.float32) * np.float32(1 / 255)


def _turned_masks(g, W, H, sh):
    """_masks of a turned clip: every pixel of its bounding box taken back into the unturned shape (to_local), so the
    corners, border and edges stay smooth; inpic is soft too; lx / ly = the local px (picture sampling)"""
    R, r, bw = g['R'], g['r'], g['bw']
    pad = sh[1] + 2 if sh[0] > 0 else 1
    pts = turned_corners([R[0] - pad, R[1] - pad, R[2] + pad, R[3] + pad], g)
    X0, Y0 = max(0, int(math.floor(min(p[0] for p in pts)))), max(0, int(math.floor(min(p[1] for p in pts))))
    X1 = min(W, int(math.ceil(max(p[0] for p in pts))) + 1)
    Y1 = min(H, int(math.ceil(max(p[1] for p in pts) + (sh[2] if sh[0] > 0 else 0))) + 1)
    if X1 <= X0 or Y1 <= Y0: return None
    py, px = np.mgrid[Y0:Y1, X0:X1].astype(np.float32); px += 0.5; py += 0.5
    lx, ly = to_local(px, py, g)
    d = sd_rrect(lx, ly, R, r)
    cov = np.clip(0.5 - d, 0, 1); ci = np.clip(0.5 - (d + bw), 0, 1) if bw > 0 else cov
    inpic = np.clip(0.5 - sd_rrect(lx, ly, g['rect'], 0.0), 0, 1)
    S = None
    if sh[0] > 0:
        ds = sd_rrect(*to_local(px, py - sh[2], g), R, r)
        S = (sh[0] * (1 - smoothstep(-sh[1], sh[1], ds))).astype(np.float32)
    return {'bbox': (X0, Y0, X1, Y1), 'cov': cov, 'ci': ci, 'inpic': np.minimum(inpic, ci), 'S': S,
            'lx': lx.astype(np.float32), 'ly': ly.astype(np.float32)}


def _turned_picture(img, g, m):
    """the source window sampled at every local px of the bounding box (RGB(A) float 0-1)"""
    rx0, ry0, rx1, ry1 = g['rect']; u0, v0, u1, v1 = g['win']; h, w = img.shape[:2]
    sx, sy = (u1 - u0) / (rx1 - rx0), (v1 - v0) / (ry1 - ry0); kx = ky = 1.0
    f = min(sx, sy)
    if f > 1.5:                                                            # GPU: mipmaps (trilinear); here: area filter
        nw, nh = max(1, rnd(w / f)), max(1, rnd(h / f))
        img = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA); kx, ky = nw / w, nh / h
    mx = ((u0 + (m['lx'] - rx0) * sx) * kx - 0.5).astype(np.float32)   # source px of the local point (continuous - 0.5)
    my = ((v0 + (m['ly'] - ry0) * sy) * ky - 0.5).astype(np.float32)
    out = cv2.remap(img, mx, my, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return out.astype(np.float32) * np.float32(1 / 255)


def draw(c, e, img, opaque=True):
    """composite the picture `img` (RGB or RGBA uint8) through the clip's box, crop and look onto c.img"""
    W, H = c.W, c.H; o = e.o; h, w = img.shape[:2]
    g = geometry(o, W, H, w, h); sh = shadow_params(o, W)
    if g['angle']: return _draw_turned(c, e, img, g, sh)
    key = ('m', W, H, w, h, tuple(g['R']), tuple(g['rect']), round(g['r'], 3), round(g['bw'], 3), sh)
    m = e.state.get(key)
    if m is None:
        for k in [k for k in e.state if isinstance(k, tuple) and k and k[0] == 'm']: del e.state[k]
        m = e.state[key] = _masks(g, W, H, sh)
    if m is None: return
    X0, Y0, X1, Y1 = m['bbox']; dst = c.img[Y0:Y1, X0:X1]
    rx0, ry0, rx1, ry1 = g['rect']
    P = np.zeros((Y1 - Y0, X1 - X0, 3), np.float32); pa = np.zeros((Y1 - Y0, X1 - X0), np.float32)
    ix0, iy0, ix1, iy1 = max(rx0, X0), max(ry0, Y0), min(rx1, X1), min(ry1, Y1)
    if ix1 > ix0 and iy1 > iy0:
        part = _picture(img, g, (ix0, iy0, ix1, iy1))
        P[iy0 - Y0:iy1 - Y0, ix0 - X0:ix1 - X0] = part[..., :3]
        pa[iy0 - Y0:iy1 - Y0, ix0 - X0:ix1 - X0] = part[..., 3] if part.shape[2] == 4 else 1.0
    ci, cov, inpic = m['ci'], m['cov'], m['inpic']
    bg = g['bg']; bga = bg[3] / 255; bgc = np.float32(bg[:3]) / 255
    a_bg = bga * ci
    a_pic = pa * ci * inpic
    A = a_pic + a_bg * (1 - a_pic)
    C = P * a_pic[..., None] + (bgc * a_bg[..., None]) * (1 - a_pic)[..., None]
    if g['bw'] > 0:
        bc = F.rgba(o.get('border_color'), (255, 255, 255, 255)); ba = bc[3] / 255
        ring = (cov - ci) * ba
        C = C + np.float32(bc[:3]) / 255 * ring[..., None]; A = A + ring
    if m['S'] is not None: dst *= (1 - m['S'])[..., None]
    dst *= (1 - A)[..., None]; dst += C
    clip = matte_clip(g['R'], W, H, shape_opaque(g, o, opaque))
    if clip == 'all': c.m = c.m * 0
    elif clip:
        mm = c.m.copy(); ax, lo, hi = clip
        if ax == 'y': mm[:max(0, lo)] = 0; mm[min(H, hi):] = 0
        else: mm[:, :max(0, lo)] = 0; mm[:, min(W, hi):] = 0
        c.m = mm


def _draw_turned(c, e, img, g, sh):
    """draw() of a turned clip (angle): the same look per pixel, sampled through the turn; the matte stays"""
    W, H = c.W, c.H; o = e.o; h, w = img.shape[:2]
    key = ('m', W, H, w, h, tuple(g['R']), tuple(g['rect']), round(g['r'], 3), round(g['bw'], 3), sh, round(g['angle'], 4))
    m = e.state.get(key)
    if m is None:
        for k in [k for k in e.state if isinstance(k, tuple) and k and k[0] in ('m', 'pic')]: del e.state[k]
        m = e.state[key] = _turned_masks(g, W, H, sh)
    if m is None: return
    X0, Y0, X1, Y1 = m['bbox']; dst = c.img[Y0:Y1, X0:X1]
    pk = ('pic', key, tuple(g['win']))                                     # a photo samples once, a video every frame
    s = e.state.get('src'); still = bool(s) and s[0] == 'image'
    part = e.state.get(pk) if still else None
    if part is None:
        part = _turned_picture(img, g, m)
        if still: e.state[pk] = part
    P = part[..., :3]; pa = part[..., 3] if part.shape[2] == 4 else 1.0
    ci, cov = m['ci'], m['cov']
    bg = g['bg']; bga = bg[3] / 255; bgc = np.float32(bg[:3]) / 255
    a_bg = bga * ci
    a_pic = pa * m['inpic']
    A = a_pic + a_bg * (1 - a_pic)
    C = P * a_pic[..., None] + (bgc * a_bg[..., None]) * (1 - a_pic)[..., None]
    if g['bw'] > 0:
        bc = F.rgba(o.get('border_color'), (255, 255, 255, 255)); ba = bc[3] / 255
        ring = (cov - ci) * ba
        C = C + np.float32(bc[:3]) / 255 * ring[..., None]; A = A + ring
    if m['S'] is not None: dst *= (1 - m['S'])[..., None]
    dst *= (1 - A)[..., None]; dst += C


def needs_matte(o):
    """a media clip needs the person matte only for pop_out (layout top with push: the head over the clip)"""
    return str(o.get('layout') or '') == 'top' and on(o.get('push'), True) and on(o.get('pop_out'))


@F.effect(NAME, 'media clip: another video, photo or sound of the project on a Video row - picture in picture, split, side by side or full frame')
def fx_media(c, e):
    o = e.o; src = str(o.get('src') or '').strip()
    if not src or kind_of(src) == 'audio': return
    if 'src' not in e.state:
        if not os.path.isfile(src): e.state['src'] = None
        elif kind_of(src) == 'image': e.state['src'] = ('image', read_image(src))
        else:
            try: e.state['src'] = ('video', VideoReader(src))
            except Exception: e.state['src'] = None
    s = e.state['src']
    if s is None: return
    if s[0] == 'image':
        img = s[1]
        if img is None: return
        opaque = bool(img[..., 3].min() >= 255)
        if opaque: img = img[..., :3]
    else:
        ft = file_time(o, c.lt, c.t)
        if on(o.get('sync')) and (ft < 0 or (s[1].dur and ft > s[1].dur)): return     # the other camera was not rolling
        img = s[1].get(max(0.0, ft))
        if img is None: return
        opaque = True
    area = push_area(o, c.W, c.H)
    if area: PF.push(c, e, area, 1.0)
    draw(c, e, img, opaque)
    PF.pop_draw(c, e)                                                      # layout top + pop_out: the head over the clip


fx_media.spec = None   # catalog entry: studio/catalog_specs.py


# ---------- sound ----------
SR = 48000


def _atempo(speed):
    """ffmpeg atempo chain for any speed (each atempo takes 0.5-2)"""
    out = []; s = speed
    while s > 2.0: out.append('atempo=2'); s /= 2
    while s < 0.5: out.append('atempo=0.5'); s /= 0.5
    if abs(s - 1) > 1e-4: out.append(f'atempo={s:.6f}')
    return out


def decode_span(src, t0, dur, speed=1.0):
    """stereo float32 [N, 2] at 48 kHz of the file from t0 for dur seconds of file time, played at `speed` (a mono
    file is heard at its own level on both sides)"""
    import subprocess
    lead = max(0.0, -t0); t0 = max(0.0, t0); dur = dur - lead
    if dur <= 0: return np.zeros((0, 2), np.float32), lead
    af = ','.join((['pan=stereo|c0=c0|c1=c0'] if channels(src) == 1 else []) + _atempo(speed)) or 'anull'
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t0:.4f}', '-t', f'{dur:.4f}', '-i', str(src), '-vn', '-af', af,
                        '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True)
    x = np.frombuffer(r.stdout, np.float32).copy().reshape(-1, 2) if r.returncode == 0 else np.zeros((0, 2), np.float32)
    return x, lead / max(0.05, speed)


_CHANNELS = {}
def channels(src):
    """channels of the first sound track (0 = none), cached per file"""
    import subprocess
    if src not in _CHANNELS:
        r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', str(src)],
                           capture_output=True, text=True)
        try: _CHANNELS[src] = int((r.stdout or '0').strip().split(',')[0] or 0)
        except ValueError: _CHANNELS[src] = 0
    return _CHANNELS[src]


def has_audio(src):
    return channels(src) > 0


def audible(plan):
    """media clips of the plan whose sound is heard (not muted, the file exists and has a sound track)"""
    return [d for d in plan if d.get('fx') == NAME and not on(d.get('mute')) and os.path.isfile(str(d.get('src') or ''))
            and kind_of(d['src']) != 'image' and has_audio(d['src'])]


def pieces(d, tl, duration):
    """[(edit t0, edit t1, file t0)] the clip's sound is made of: one piece, or one per kept segment when synced"""
    a, b = max(0.0, float(d['start'])), min(float(d['end']), duration)
    if b <= a: return []
    if not on(d.get('sync')) or not (tl or {}).get('segments'):
        return [(a, b, file_time(d, 0.0, a, tl))]
    off = num(d.get('offset'), 0.0); out = []
    for s in tl['segments']:
        s0, s1 = max(a, s['out_start']), min(b, s['out_end'])
        if s1 > s0: out.append((s0, s1, s['src_start'] + (s0 - s['out_start']) + off))
    return out


def audio_bed(plan, duration, out_wav, tl=None, voice_lufs=None, tracks=None, log=print):
    """The sound of every audible media clip placed on the timeline (stereo float WAV of `duration` s), each levelled to
    the voice (match=1, default) then moved by its volume (dB) and its row's gain, with the clip's fades. None when no
    clip makes a sound. The master (studio.master) brings the whole mix to the target loudness under the ceiling."""
    from . import voice_dsp as D
    from . import voice as V
    clips = audible(plan)
    if not clips: return None
    n = int(round(duration * SR)); bed = np.zeros((n, 2), np.float32); placed = 0
    for d in clips:
        speed = 1.0 if on(d.get('sync')) else max(0.05, num(d.get('speed'), 1.0))
        parts = []
        for e0, e1, f0 in pieces(d, tl, duration):
            x, lead = decode_span(d['src'], f0, (e1 - e0) * speed, speed)
            parts.append((e0, e1, x, lead))
        allx = [p[2] for p in parts if len(p[2])]
        if not allx: continue
        gain_db = num(d.get('volume'), 0.0) + num(((tracks or {}).get(d.get('track')) or {}).get('gain_db'), 0.0)
        if on(d.get('match'), True) and voice_lufs is not None:
            lv = D.loudness(np.concatenate(allx))
            if lv > -60: gain_db += max(-30.0, min(24.0, voice_lufs - lv))
        g = np.float32(10 ** (gain_db / 20))
        fi, fo = num(d.get('fade_in'), 0.0), num(d.get('fade_out'), 0.0); cs, ce = float(d['start']), float(d['end'])
        for e0, e1, x, lead in parts:
            i0 = int(round((e0 + lead) * SR)); m = min(len(x), n - i0, int(round((e1 - e0 - lead) * SR)))
            if m <= 0: continue
            t = (i0 + np.arange(m)) / SR
            env = np.ones(m, np.float32)
            if fi > 0: env *= np.clip((t - cs) / fi, 0, 1).astype(np.float32)
            if fo > 0: env *= np.clip((ce - t) / fo, 0, 1).astype(np.float32)
            k = min(m, int(SR * 0.005))                                        # 5 ms ramps at every join: no clicks
            if k > 1: ramp = np.linspace(0, 1, k, dtype=np.float32); env[:k] *= ramp; env[-k:] *= ramp[::-1]
            bed[i0:i0 + m] += x[:m] * (g * env)[:, None]
        placed += 1
    if not placed: return None
    V.save_wav(out_wav, bed)
    log(f'  media sound: {placed} clip(s) under the mix')
    return Path(out_wav)


def mix_with(sfx_wav, bed_wav, out_wav):
    """one stereo WAV with the sound effects and the media sound (either may be None)"""
    from . import voice as V
    if not bed_wav: return sfx_wav
    if not sfx_wav: return bed_wav
    a, b = V.load_audio(sfx_wav, mono=False), V.load_audio(bed_wav, mono=False)
    n = max(len(a), len(b)); out = np.zeros((n, 2), np.float32); out[:len(a)] += a; out[:len(b)] += b
    V.save_wav(out_wav, out); return Path(out_wav)
