"""Background replacement, registered into the effects library on import.

  bg-replace   the person stays, everything behind them is replaced:
               mode=image|video|color|blur|gradient, source (image/video path, '@12.5' = a frame of this video,
               'clip.mp4@3' = a frame of another clip; in video mode '@t' plays from t), color, color2, angle,
               blur (blur mode), dof (image/video blur), wrap (light wrap), soft (edge feather), choke, spill,
               shadow, bright, fade, refine, clean.

How it stays clean (studio.matting):
  * the matte is the stabilised high-resolution track matte, re-solved at output resolution along the outline
    (colour guided filter) - hair strands, helmet rim and fingers follow the real edges;
  * the person's colour in semi-transparent pixels is decontaminated (blur-fusion foreground estimation), so no
    halo of the old background shows on the new one; what is left of the old colour cast is suppressed (spill);
  * light wrap bleeds the new background's light over the edge, a soft shadow can ground the person.
c.m stays the person matte (the refined one), so effects later in the plan still go "behind the person".
"""
import math
import os

import cv2
import numpy as np

from . import matting as M
from .common import fx

F = fx()
effect, clamp = F.effect, F.clamp


def _rgb01(v, default):
    return np.array(F.rgb(v, default), np.float32) / 255


def _num(e, k, d):
    try: return float(e.o.get(k, d))
    except (TypeError, ValueError): return float(d)


def _flag(e, k, d=True):
    v = e.o.get(k, d)
    return str(v).strip().lower() not in ('0', '', 'false', 'no', 'off') if not isinstance(v, bool) else v


def _cover(img, W, H, fit='cover'):
    """Resize an RGB uint8 image to W x H: cover (crop, centred a bit high) or contain (blurred fill behind)."""
    h, w = img.shape[:2]
    if fit == 'contain':
        k = min(W / w, H / h); nw, nh = max(1, int(w * k)), max(1, int(h * k))
        back = _cover(img, W, H, 'cover'); back = cv2.GaussianBlur(cv2.resize(back, (W // 8, H // 8), interpolation=cv2.INTER_AREA), (0, 0), 3)
        back = cv2.resize(back, (W, H), interpolation=cv2.INTER_LINEAR)
        x0, y0 = (W - nw) // 2, (H - nh) // 2
        back[y0:y0 + nh, x0:x0 + nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
        return back
    k = max(W / w, H / h); nw, nh = max(W, int(round(w * k))), max(H, int(round(h * k)))
    r = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
    x0 = (nw - W) // 2; y0 = int((nh - H) * 0.4)
    return np.ascontiguousarray(r[y0:y0 + H, x0:x0 + W])


def _read_frame(src, t, c):
    cap = cv2.VideoCapture(src); fps = cap.get(cv2.CAP_PROP_FPS) or 30
    i = int(round(float(t) * fps)); cap.set(cv2.CAP_PROP_POS_FRAMES, i); ok, f = cap.read(); cap.release()
    if not ok: return None
    f = cv2.cvtColor(f, cv2.COLOR_BGR2RGB)
    if src == c.src and getattr(c, 'grade_at', None): f = c.grade_at(i, f)       # same colour as the rest of the reel
    return f


def _source(c, e):
    """New background (H, W, 3) float32 0-1 for this frame, or None for blur mode."""
    W, H = c.W, c.H; mode = str(e.o.get('mode', 'blur')).lower(); src = str(e.o.get('source', '') or '')
    fit = str(e.o.get('fit', 'cover')).lower(); st = e.state
    if mode == 'color':
        return np.broadcast_to(_rgb01(e.o.get('color'), (18, 18, 22)), (H, W, 3))
    if mode == 'gradient':
        if 'grad' not in st:
            a, b = _rgb01(e.o.get('color'), (255, 214, 10)), _rgb01(e.o.get('color2'), (255, 94, 58))
            ang = math.radians(_num(e, 'angle', 90)); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
            p = ((xx / W - 0.5) * math.cos(ang) * W / H + (yy / H - 0.5) * math.sin(ang)) + 0.5
            p = np.clip(p, 0, 1)[..., None]; st['grad'] = (a * (1 - p) + b * p).astype(np.float32); st['grad_p'] = p
        return st['grad']
    if mode == 'image' or (mode == 'video' and '@' in src and not os.path.exists(src)):
        if mode == 'video':                                     # '@t' / 'clip.mp4@t': play from t
            path, _, t0 = src.rpartition('@'); path = path or c.src
            if 'vid' not in st:
                from .common import Frames
                cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS) or 30; n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)); cap.release()
                st['vid'] = (Frames(path, None), float(t0 or 0), fps, max(1, n), path)
            rd, ts, fps, n, path = st['vid']; fi = int(round((ts + c.lt) * fps)) % n; f = rd.get(fi)
            if f is None: return None
            if path == c.src and getattr(c, 'grade_at', None): f = c.grade_at(fi, f)
            return _prep(_cover(f, W, H, fit), e)
        if 'img' not in st:
            if '@' in src and not os.path.exists(src):
                path, _, t = src.rpartition('@'); f = _read_frame(path or c.src, t or 0, c)
            elif src and os.path.exists(src):
                f = cv2.imread(src, cv2.IMREAD_COLOR); f = cv2.cvtColor(f, cv2.COLOR_BGR2RGB) if f is not None else None
            else:
                f = None
            st['img'] = _prep(_cover(f, W, H, fit), e) if f is not None else None
        return st['img']
    if mode == 'video':
        if 'vid' not in st:
            from .common import Frames
            cap = cv2.VideoCapture(src); fps = cap.get(cv2.CAP_PROP_FPS) or 30; n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)); cap.release()
            st['vid'] = (Frames(src, None), 0.0, fps, max(1, n), src)
        rd, ts, fps, n, _ = st['vid']; f = rd.get(int(round((ts + c.lt) * fps)) % n)
        return _prep(_cover(f, W, H, fit), e) if f is not None else None
    return None                                                  # blur


def _prep(rgb_u8, e):
    """Optional background blur (depth of field) and brightness, done once per still."""
    img = rgb_u8.astype(np.float32) * np.float32(1 / 255)
    b = _num(e, 'dof', 0)
    if b > 0: img = _soft_blur(img, b)
    k = _num(e, 'bright', 0)
    if k: img = np.clip(img * (1 + k), 0, 1)
    return img


def _soft_blur(img, amount):
    """Gaussian blur scaled to the frame (amount 1 = sigma 2% of the height), computed at 1/4 size."""
    H, W = img.shape[:2]; s = max(0.5, amount * 0.02 * H / 4)
    small = cv2.resize(img, (max(1, W // 4), max(1, H // 4)), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(small, (0, 0), s), (W, H), interpolation=cv2.INTER_LINEAR)


def _blur_behind(img, m, amount):
    """Blur the original background only (normalised convolution: the person does not smear into it)."""
    H, W = m.shape; s = max(0.5, amount * 0.02 * H / 4); q = (max(1, W // 4), max(1, H // 4))
    w = cv2.resize(1 - m, q, interpolation=cv2.INTER_AREA)
    num = cv2.GaussianBlur(cv2.resize(img, q, interpolation=cv2.INTER_AREA) * w[..., None], (0, 0), s)
    den = cv2.GaussianBlur(w, (0, 0), s)[..., None] + 1e-4
    return cv2.resize(num / den, (W, H), interpolation=cv2.INTER_LINEAR)


_HI = {}


def _hi_matte(c):
    """The tracked high-resolution, temporally stabilised matte of this frame, if the track has one."""
    try:
        from .track import hi_store
        key = c.src
        if key not in _HI: _HI[key] = hi_store(c.src)
        st = _HI[key]
        return st.hi(c.frame) if st is not None else None
    except Exception:
        return None


@effect('bg-replace', 'replace the background behind the person: image, video, colour, gradient or blur')
def fx_bg_replace(c, e):
    W, H = c.W, c.H
    k = clamp(c.lt / max(_num(e, 'fade', 0), 1e-3)) * clamp((e.d - c.lt) / max(_num(e, 'fade', 0), 1e-3)) if _num(e, 'fade', 0) > 0 else 1.0
    # 1. matte at output resolution
    m = c.m
    if _flag(e, 'refine', True):
        hi = _hi_matte(c)
        src = hi if hi is not None else cv2.resize(c.m, (max(1, W // 2), max(1, H // 2)), interpolation=cv2.INTER_AREA)
        m = M.refine((c.img * 255).astype(np.uint8) if c.img.dtype != np.uint8 else c.img, src)
    choke = _num(e, 'choke', 0); soft = _num(e, 'soft', 0)
    if choke:                                                   # px at 1080 wide; + shrinks, - grows
        r = abs(choke) * W / 1080
        if r >= 0.5:
            ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(r) + 1,) * 2)
            m = cv2.erode(m, ker) if choke > 0 else cv2.dilate(m, ker)
    if soft > 0: m = cv2.GaussianBlur(m, (0, 0), soft * W / 1080)
    m = np.ascontiguousarray(m, np.float32)
    # 2. new background
    mode = str(e.o.get('mode', 'blur')).lower()
    bg = _blur_behind(c.img, m, max(0.5, _num(e, 'blur', 1.0))) if mode == 'blur' else _source(c, e)
    if bg is None: bg = _blur_behind(c.img, m, 1.0)
    if mode in ('color', 'gradient'):                          # see-through colour / gradient: a wash over the original background
        a1, a2 = F.alpha(e.o.get('color'), 1.0), F.alpha(e.o.get('color2'), 1.0) if mode == 'gradient' else 1.0
        if a1 < 1 or a2 < 1:
            a = a1 if mode == 'color' else (a1 * (1 - e.state['grad_p']) + a2 * e.state['grad_p']).astype(np.float32)
            bg = bg * a + c.img * (1 - a)
    if mode == 'blur' and _num(e, 'bright', 0): bg = np.clip(bg * (1 + _num(e, 'bright', 0)), 0, 1)
    # 3. person colour without the old background
    img = np.ascontiguousarray(c.img, np.float32)
    keep = img.copy() if k < 1 else None                        # fading: the original is still needed
    Fg = M.foreground(img, m, spill=_num(e, 'spill', 0.5), inplace=True) if _flag(e, 'clean', True) else img
    # 4. optional soft shadow on the new background
    sh = _num(e, 'shadow', 0)
    if sh > 0:
        q = (max(1, W // 4), max(1, H // 4)); ms = cv2.resize(m, q, interpolation=cv2.INTER_AREA)
        dx, dy = _num(e, 'shadow_x', 0.015) * q[0], _num(e, 'shadow_y', 0.02) * q[1]
        ms = cv2.warpAffine(ms, np.float32([[1, 0, dx], [0, 1, dy]]), q)
        ms = cv2.GaussianBlur(ms, (0, 0), max(1.0, 0.02 * q[1]))
        shade = cv2.resize(ms, (W, H), interpolation=cv2.INTER_LINEAR)[..., None] * np.float32(0.55 * sh)
        bg = bg * (1 - shade)
    # 5. composite + light wrap
    wr = _num(e, 'wrap', 0.3)
    out = M.composite(Fg, m, bg, M.light_wrap(bg, m, wr) if wr > 0 else None)
    c.img = out if k >= 1 else keep * (1 - k) + out * k
    c.m = m if k >= 1 else c.m * (1 - k) + m * k


fx_bg_replace.spec = {
    'name': 'bg-replace', 'label': 'Background replace', 'category': 'background', 'track': 'camera',
    'desc': 'Replaces everything behind the person (image, video, colour, gradient or blurred original) with clean '
            'hair and helmet edges; effects after it still go behind the person.',
    'default_duration': 5.0,
    'params': [
        {'key': 'mode', 'type': 'enum', 'options': ['blur', 'image', 'video', 'color', 'gradient'], 'default': 'blur', 'label': 'Background'},
        {'key': 'source', 'type': 'media', 'default': '', 'label': 'Source',
         'help': 'image or video file; @12.5 = a frame of this video (in video mode it plays from 12.5 s); clip.mp4@3'},
        {'key': 'fit', 'type': 'enum', 'options': ['cover', 'contain'], 'default': 'cover', 'label': 'Fit'},
        {'key': 'color', 'type': 'color', 'default': '#121216', 'alpha': True, 'label': 'Colour', 'help': 'colour mode / first gradient colour'},
        {'key': 'color2', 'type': 'color', 'default': '#FF5E3A', 'alpha': True, 'label': 'Colour 2', 'help': 'gradient end colour'},
        {'key': 'angle', 'type': 'float', 'default': 90, 'min': 0, 'max': 360, 'label': 'Gradient angle'},
        {'key': 'blur', 'type': 'float', 'default': 1.0, 'min': 0.5, 'max': 4, 'label': 'Blur', 'help': 'blur mode: how much the original background is blurred'},
        {'key': 'dof', 'type': 'float', 'default': 0, 'min': 0, 'max': 4, 'label': 'Depth blur', 'help': 'image/video mode: blur the new background (depth of field)'},
        {'key': 'bright', 'type': 'float', 'default': 0, 'min': -0.8, 'max': 0.8, 'label': 'Background brightness'},
        {'key': 'wrap', 'type': 'float', 'default': 0.3, 'min': 0, 'max': 1, 'label': 'Light wrap'},
        {'key': 'soft', 'type': 'float', 'default': 0, 'min': 0, 'max': 6, 'label': 'Edge softness', 'help': 'feather in px at 1080'},
        {'key': 'choke', 'type': 'float', 'default': 0, 'min': -6, 'max': 6, 'label': 'Edge choke', 'help': '+ shrinks the matte, - grows it (px at 1080)'},
        {'key': 'spill', 'type': 'float', 'default': 0.5, 'min': 0, 'max': 1, 'label': 'Spill suppression'},
        {'key': 'shadow', 'type': 'float', 'default': 0, 'min': 0, 'max': 1, 'label': 'Shadow'},
        {'key': 'fade', 'type': 'float', 'default': 0, 'min': 0, 'max': 2, 'label': 'Fade in/out (s)'},
        {'key': 'refine', 'type': 'bool', 'default': True, 'label': 'Hi-res edge refine'},
        {'key': 'clean', 'type': 'bool', 'default': True, 'label': 'Clean edge colour', 'help': 'remove the old background from hair / edge pixels'},
    ],
}
