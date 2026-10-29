"""Understand a reference (someone else's reel, ad, motion piece, screenshot or photo) so a client AI can adapt the idea
for its own brand - never reuse the material. Facts only, computed here, deterministic for the same file:

  video   size, fps, aspect; shots with their cut times and a transition guess (cut, dissolve, flash, zoom, fade);
          pacing; a contact sheet and one keyframe per shot; palette per shot and overall; motion energy and a camera
          guess per shot; faces per keyframe; likely text areas, burned-in captions and text changes; audio profile
          (voice / music / effects by simple heuristics, integrated loudness, beat grid when periodic, strong hits,
          a labelled timeline); transcript on demand; a heuristic structure (hook, sections, close).
  image   size, palette, look, layout regions (flat vs busy), likely text areas, faces, a downscaled copy.
  audio   the audio part only.

usage: python -m studio reference <file> <out_dir> [--transcribe] [--model small] [--lang xx] [--sha HEX] [--force]
       python -m studio reference <file> <out_dir> --frames 1.2,3.4 [--width 640]
Writes <out_dir>/reference.json, contact.jpg, shots/shot_NNN.jpg (images: preview.jpg), frames/*.jpg.
Cached in out_dir by the file's sha256 and VERSION: a second run returns at once; --transcribe on a cached analysis only
adds the words. Every number here comes from a measurement; the heuristics are named as such in the output.
"""
import argparse, hashlib, json, math, shutil, subprocess, threading, time
from pathlib import Path

import numpy as np

from .common import FONTS, MODELS, MediaError, emit, json_cli, probe, run_cli, source_filters, tonemap_chain

VERSION = 1
IMAGE_EXT = {'.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.tif', '.tiff'}
MAX_SECONDS = 900               # a reference is a reel, an ad, a clip: up to 15 minutes
MAX_FRAMES = 12                 # frames per --frames call
SAMPLE_LONG = 640               # long side of the sampled frames (keyframes, contact sheet tiles, palettes, text)
SAMPLES_MAX = 300               # sampled frames per video (rate 1-4 fps)
SMALL = (64, 36)                # stored analysis frames (transitions, camera): 64 x 36 grey, or 36 x 64 portrait
CUT_ABS, CUT_REL = 20.0, 3.0    # hard cut: grey frame diff (0-255, 160 x 90) above CUT_ABS and CUT_REL x the local median
MIN_SHOT = 0.25
HEURISTIC_NOTE = ('transitions, motion level, camera, voice / music / effects, beats, hits, text areas, captions and structure '
                  'are heuristics from measurements (frame differences, optical flow, VAD, spectral features): read them as '
                  'hints and check the keyframes and the contact sheet')


def r3(x): return round(float(x), 3)


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()


def save_json(path, obj):
    tmp = Path(path).with_suffix('.tmp')
    tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8'); tmp.replace(path)


def progress(pct, msg):
    emit('progress', stage='reference', done=round(pct, 1), total=100, msg=msg)


# ---------------------------------------------------------------------------------------------------------------
# colour
# ---------------------------------------------------------------------------------------------------------------
def hexc(c):
    return '#%02X%02X%02X' % tuple(int(max(0, min(255, round(float(v))))) for v in c)


def dominant_colours(px, k=6, iters=12):
    """k-means with a fixed start (luminance quantiles): same pixels, same answer. [{hex, share}] by share."""
    pts = np.asarray(px, np.float64).reshape(-1, 3)
    if not len(pts): return []
    pts = pts[::max(1, len(pts) // 20000)]
    order = np.argsort(pts @ np.array([0.2126, 0.7152, 0.0722]), kind='stable')
    cent = np.array([pts[order[int((j + 0.5) / k * len(pts))]] for j in range(k)])
    a = np.zeros(len(pts), int)
    for _ in range(iters):
        a = (((pts[:, None, :] - cent[None]) ** 2).sum(2)).argmin(1)
        for j in range(k):
            m = a == j
            if m.any(): cent[j] = pts[m].mean(0)
    shares = {}
    for j in range(k):
        c = int((a == j).sum())
        if c: shares[hexc(cent[j])] = shares.get(hexc(cent[j]), 0) + c / len(pts)
    return sorted(({'hex': h, 'share': round(s, 3)} for h, s in shares.items()), key=lambda c: -c['share'])


def look_of(rgb):
    """brightness / saturation / contrast of an RGB uint8 image (any size)"""
    import cv2
    hsv = cv2.cvtColor(np.ascontiguousarray(rgb), cv2.COLOR_RGB2HSV).reshape(-1, 3).astype(np.float32)
    lum = (np.asarray(rgb, np.float32).reshape(-1, 3) @ np.array([0.2126, 0.7152, 0.0722], np.float32)) / 255
    L, S, C = float(lum.mean()), float(hsv[:, 1].mean() / 255), float(lum.std())
    return {'brightness': 'dark' if L < 0.3 else 'light' if L > 0.65 else 'mid', 'luminance': r3(L),
            'saturation': r3(S), 'colourful': 'muted' if S < 0.2 else 'vivid' if S > 0.45 else 'moderate', 'contrast': r3(C)}


# ---------------------------------------------------------------------------------------------------------------
# picture facts: text areas, regions, faces
# ---------------------------------------------------------------------------------------------------------------
def text_boxes(rgb, max_boxes=20, avoid=None):
    """Likely text lines (no OCR): high-contrast strokes in short, wide, densely filled runs. Boxes as fractions.
    avoid: boxes (fractions) whose inside is not text (faces: eyes and teeth look like strokes)."""
    import cv2
    H0, W0 = rgb.shape[:2]; k = 720 / max(H0, W0)
    g = cv2.cvtColor(np.ascontiguousarray(rgb), cv2.COLOR_RGB2GRAY)
    if k < 1: g = cv2.resize(g, (max(1, round(W0 * k)), max(1, round(H0 * k))), interpolation=cv2.INTER_AREA)
    H, W = g.shape
    grad = cv2.morphologyEx(g, cv2.MORPH_GRADIENT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    _, bw = cv2.threshold(grad, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
    if bw.mean() > 0.5 * 255: return []                               # a texture everywhere: nothing reads as text
    joined = cv2.morphologyEx(bw, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (max(5, W // 70), 1)))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(joined, connectivity=8)
    out = []
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if h < max(6, H * 0.008) or h > H * 0.14 or w < 1.6 * h or w < W * 0.03: continue
        fill = cv2.countNonZero(bw[y:y + h, x:x + w]) / float(w * h)
        if not 0.25 <= fill <= 0.85: continue
        # strokes: text has many vertical transitions along its middle row
        row = bw[y + h // 2, x:x + w] > 0; flips = int(np.count_nonzero(row[1:] != row[:-1]))
        if flips < max(4, 0.12 * w / max(1, h) * 2): continue
        cx, cy = (x + w / 2) / W, (y + h / 2) / H
        if any(ax <= cx <= ax + aw and ay <= cy <= ay + ah for ax, ay, aw, ah in avoid or []): continue
        out.append([x / W, y / H, w / W, h / H])
    # merge pieces of one line (same row, close)
    out.sort(key=lambda b: (round(b[1] * 50), b[0])); merged = []
    for b in out:
        m = next((c for c in merged if abs((c[1] + c[3] / 2) - (b[1] + b[3] / 2)) < 0.5 * max(c[3], b[3])
                  and b[0] - (c[0] + c[2]) < 2.0 * max(c[3], b[3]) * H / W), None)
        if m:
            x0, y0 = min(m[0], b[0]), min(m[1], b[1]); x1, y1 = max(m[0] + m[2], b[0] + b[2]), max(m[1] + m[3], b[1] + b[3])
            m[:] = [x0, y0, x1 - x0, y1 - y0]
        else: merged.append(list(b))
    merged.sort(key=lambda b: -b[2] * b[3])
    return sorted(([r3(v) for v in b] for b in merged[:max_boxes]), key=lambda b: (b[1], b[0]))


def regions(rgb):
    """Layout: flat areas (room for graphics / text) and busy areas, from a grid of cells. Boxes as fractions."""
    import cv2
    H0, W0 = rgb.shape[:2]; k = 480 / max(H0, W0)
    small = cv2.resize(np.ascontiguousarray(rgb), (max(8, round(W0 * k)), max(8, round(H0 * k))), interpolation=cv2.INTER_AREA)
    H, W = small.shape[:2]; g = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    edges = cv2.Canny(g, 60, 150) > 0
    cell = max(8, min(H, W) // 12); gh, gw = H // cell, W // cell
    if not gh or not gw: return {'grid': [0, 0], 'flat': [], 'busy': [], 'flat_share': 0, 'busy_share': 0}
    std = np.zeros((gh, gw)); ed = np.zeros((gh, gw)); mean = np.zeros((gh, gw, 3))
    for r in range(gh):
        for c in range(gw):
            sl = (slice(r * cell, (r + 1) * cell), slice(c * cell, (c + 1) * cell))
            std[r, c] = g[sl].std(); ed[r, c] = edges[sl].mean(); mean[r, c] = small[sl].reshape(-1, 3).mean(0)
    flat = (std < 7) & (ed < 0.02)
    busy = (ed > 0.09) | (std > 38)
    def comps(mask, same_colour):
        seen = np.zeros_like(mask); res = []
        for r in range(gh):
            for c in range(gw):
                if not mask[r, c] or seen[r, c]: continue
                stack = [(r, c)]; seen[r, c] = True; cells = []
                while stack:
                    y, x = stack.pop(); cells.append((y, x))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < gh and 0 <= xx < gw and mask[yy, xx] and not seen[yy, xx] and \
                                (not same_colour or np.abs(mean[yy, xx] - mean[y, x]).max() < 18):
                            seen[yy, xx] = True; stack.append((yy, xx))
                ys = [p[0] for p in cells]; xs = [p[1] for p in cells]
                y0, y1, x0, x1 = min(ys), max(ys) + 1, min(xs), max(xs) + 1
                share = len(cells) / (gh * gw)
                if share < 0.03: continue
                col = np.mean([mean[p] for p in cells], 0)
                res.append({'box': [r3(x0 / gw), r3(y0 / gh), r3((x1 - x0) / gw), r3((y1 - y0) / gh)], 'share': r3(share),
                            'fill': r3(len(cells) / ((y1 - y0) * (x1 - x0))), 'colour': hexc(col)})
        return sorted(res, key=lambda d: -d['share'])[:6]
    return {'grid': [gw, gh], 'flat': comps(flat, True), 'busy': [{k: v for k, v in d.items() if k != 'colour'} for d in comps(busy, False)],
            'flat_share': r3(flat.mean()), 'busy_share': r3(busy.mean())}


_FD = {}


def faces(rgb):
    """Faces (YuNet): count and the largest one's centre and height as fractions of the frame."""
    import cv2
    H, W = rgb.shape[:2]; k = min(1.0, 480 / max(H, W)); w, h = max(16, round(W * k)), max(16, round(H * k))
    img = cv2.cvtColor(cv2.resize(np.ascontiguousarray(rgb), (w, h), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2BGR)
    try:
        fd = _FD.get((w, h))
        if fd is None:
            fd = cv2.FaceDetectorYN.create(str(MODELS / 'yunet.onnx'), '', (w, h), 0.7, 0.3, 20); _FD[(w, h)] = fd
        _, f = fd.detect(img)
    except Exception:
        return None
    if f is None or not len(f): return {'count': 0}
    f = [r for r in f if r[3] >= 0.04 * h]
    if not f: return {'count': 0}
    big = max(f, key=lambda r: r[2] * r[3])
    boxes = [[r3((r[0] - 0.15 * r[2]) / w), r3((r[1] - 0.1 * r[3]) / h), r3(1.3 * r[2] / w), r3(1.25 * r[3] / h)] for r in f]
    return {'count': len(f), 'x': r3((big[0] + big[2] / 2) / w), 'y': r3((big[1] + big[3] / 2) / h), 'h': r3(big[3] / h), 'boxes': boxes}


def read_rgb(path):
    from PIL import Image, ImageOps
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)
        if getattr(im, 'n_frames', 1) > 1: im.seek(0)
        return np.asarray(im.convert('RGB'))


# ---------------------------------------------------------------------------------------------------------------
# video: one decode pass
# ---------------------------------------------------------------------------------------------------------------
def decode_pass(path, info, samples_dir, rate, on_progress):
    """Grey 160 x 90 frames at the video's own rate (frame diffs, luminance; 64 x 36 copies kept for transitions and
    camera) and sampled colour frames at `rate` fps (SAMPLE_LONG px) written as JPEGs. One ffmpeg decode."""
    import cv2
    portrait = info['w'] <= info['h']
    gw, gh = (90, 160) if portrait else (160, 90)
    sw, sh = (SMALL[1], SMALL[0]) if portrait else SMALL
    samples_dir.mkdir(parents=True, exist_ok=True)
    for f in samples_dir.glob('s_*.jpg'): f.unlink()
    fps = info['fps']; fr = info.get('fr') or ''
    fps_expr = fr if (not info.get('vfr') and '/' in str(fr) and abs(eval_rate(fr) - fps) < 1e-3) else f'{fps:.6f}'
    pre = source_filters(info, tonemap=False)
    tm = (',' + tonemap_chain(info)) if info.get('hdr') else ''
    scale = f'scale=-2:{SAMPLE_LONG}' if portrait else f'scale={SAMPLE_LONG}:-2'
    fc = (f'[0:v]{pre},split=2[a][b];[a]fps={fps_expr},scale={gw}:{gh}:flags=area,format=gray[g];'
          f'[b]fps={rate:.6f},{scale}{tm},format=yuvj420p[s]')
    cmd = ['ffmpeg', '-v', 'error', '-i', str(path), '-an', '-sn', '-filter_complex', fc, '-map', '[g]', '-f', 'rawvideo', 'pipe:1',
           '-map', '[s]', '-q:v', '4', str(samples_dir / 's_%05d.jpg')]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)
    errs = []
    threading.Thread(target=lambda: errs.append(p.stderr.read()), daemon=True).start()
    n = gw * gh; buf = bytearray(n); mv = memoryview(buf); prev = None
    expect = max(1, int(info['dur'] * fps) + 2)
    stride = 2 if expect > 30000 else 1
    small = np.zeros((expect // stride + 64, sh, sw), np.uint8); diffs = []; luma = []; kept = 0
    step = max(1, expect // 40)
    while True:
        got = 0
        while got < n:
            r = p.stdout.readinto(mv[got:])
            if not r: break
            got += r
        if got < n: break
        cur = np.frombuffer(buf, np.uint8).reshape(gh, gw)
        c16 = cur.astype(np.int16)
        diffs.append(0.0 if prev is None else float(np.abs(c16 - prev).mean())); prev = c16
        luma.append(float(cur.mean()))
        if (len(diffs) - 1) % stride == 0:
            if kept >= len(small): small = np.concatenate([small, np.zeros((len(small) // 2 + 64, sh, sw), np.uint8)])
            small[kept] = cv2.resize(cur, (sw, sh), interpolation=cv2.INTER_AREA); kept += 1
        if on_progress and len(diffs) % step == 0: on_progress(min(1.0, len(diffs) / expect))
    code = p.wait()
    if not diffs:
        err = (errs[0] if errs else b'').decode(errors='replace').strip().splitlines()[-1:] or ['']
        raise MediaError(f'The video track of {Path(path).name} could not be decoded ({err[0][:160]}).')
    return {'diffs': np.array(diffs, np.float32), 'luma': np.array(luma, np.float32), 'small': small[:kept], 'stride': stride,
            'fps': fps, 'code': code}


def eval_rate(s):
    try:
        a, _, b = str(s).partition('/'); return float(a) / float(b or 1)
    except (ValueError, ZeroDivisionError):
        return 0.0


def hard_cuts(d, fps):
    """Frame indices i where frame i starts a new shot: a single-frame spike in the grey difference, well above both
    the absolute floor and the local level (camera moves and fades are spread over many frames)."""
    out = []; w = max(3, int(round(fps * 0.5)))
    for i in np.flatnonzero(d >= CUT_ABS):
        if i < 1: continue
        nb = np.concatenate([d[max(1, i - w):i], d[i + 1:i + 1 + w]])
        loc = float(np.median(nb)) if len(nb) else 0.0
        if d[i] >= CUT_REL * max(1.5, loc):
            if out and (i - out[-1][0]) / fps < MIN_SHOT:
                if d[i] > out[-1][1]: out[-1] = (int(i), float(d[i]))
                continue
            out.append((int(i), float(d[i])))
    return out


def flow_fit(a, b):
    """Optical flow a -> b on two small grey frames, fitted to scale about the centre + translation.
    Returns (scale per frame, tx, ty in fractions of the width, r2 of the fit, mean |flow| in fractions)."""
    import cv2
    f = cv2.calcOpticalFlowFarneback(a, b, None, 0.5, 2, 7, 3, 5, 1.1, 0)
    h, w = a.shape; ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    px, py = xs - (w - 1) / 2, ys - (h - 1) / 2
    fx, fy = f[..., 0] - f[..., 0].mean(), f[..., 1] - f[..., 1].mean()
    s = float((fx * px + fy * py).sum() / max(1e-6, (px * px + py * py).sum()))
    res = ((fx - s * px) ** 2 + (fy - s * py) ** 2).sum(); tot = (fx ** 2 + fy ** 2).sum()
    r2 = float(1 - res / tot) if tot > 1e-6 else 0.0
    return s, float(f[..., 0].mean() / w), float(f[..., 1].mean() / w), r2, float(np.hypot(f[..., 0], f[..., 1]).mean() / w)


def aligned(A, B):
    """Is B the picture of A moved / zoomed? Affine ECC on two small grey frames: (residual after alignment on the
    central 80 %, scale of B relative to A), or (None, None) when no alignment converges."""
    import cv2
    a, b = A.astype(np.float32), B.astype(np.float32); h, w = a.shape
    warp = np.eye(2, 3, dtype=np.float32)
    try:
        _, warp = cv2.findTransformECC(a, b, warp, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 80, 1e-5), None, 3)
    except cv2.error:
        return None, None
    bw = cv2.warpAffine(b, warp, (w, h), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    y0, x0 = h // 10, w // 10
    res = float(np.abs(a[y0:h - y0, x0:w - x0] - bw[y0:h - y0, x0:w - x0]).mean())
    return res, float(1 / math.sqrt(max(1e-6, abs(np.linalg.det(warp[:, :2])))))


def transitions(V, dur):
    """Shot boundaries with a transition guess: cut, flash, zoom (fast scale change at a cut), dissolve (a straight
    blend of the two shots over several frames), fade (through black). Times are the first frame of the new shot."""
    d, L, S, k, fps = V['diffs'], V['luma'], V['small'], V['stride'], V['fps']
    n = len(d); out = []
    cuts = hard_cuts(d, fps)
    # flashes: a short run of frames much brighter than both sides
    flash_runs = []; i = 1; w0, w1 = max(2, round(0.15 * fps)), max(4, round(0.45 * fps))
    while i < n - 1:
        if L[i] >= 150:
            j = i
            while j + 1 < n and L[j + 1] >= 150 and j - i < 0.5 * fps: j += 1
            before = L[max(0, i - w1):max(1, i - w0 + 1)]; after = L[min(n - 1, j + w0):min(n, j + w1 + 1)]
            if len(before) and len(after) and (j - i + 1) <= 0.45 * fps and L[i:j + 1].max() >= max(np.median(before), np.median(after)) + 45:
                flash_runs.append((i, j, max(float(np.median(before)), float(np.median(after)))))
            i = j + 1
        else: i += 1
    used = set()
    for a, b, base in flash_runs:
        # a flash with a cut in it is handled with the cuts below; here only a white-out that hides the change
        if any(a - 3 <= c[0] <= b + 3 for c in cuts): continue
        pa, pb = max(0, (a - 3) // k), min(len(S) - 1, (b + 3) // k)
        if float(np.abs(S[pa].astype(np.int16) - S[pb]).mean()) < 12: continue
        a0 = a
        while a0 > 1 and L[a0 - 1] > base + 10 and a - a0 < 0.4 * fps: a0 -= 1
        b0 = b
        while b0 < n - 2 and L[b0 + 1] > base + 10 and b0 - b < 0.4 * fps: b0 += 1
        out.append({'i': b + 1, 'type': 'flash', 'start_i': a0, 'dur': r3((b0 - a0 + 1) / fps), 'strength': r3(L[a:b + 1].max() - base)})
    # dips to black
    i = 1
    while i < n - 1:
        if L[i] <= 16:
            j = i
            while j + 1 < n and L[j + 1] <= 16: j += 1
            lb, la = L[max(0, i - w1):i], L[j + 1:j + 1 + w1]
            if (j - i + 1) <= 1.5 * fps and len(lb) and len(la) and np.median(lb) >= 35 and np.median(la) >= 35:
                inside = [c for c in cuts if i - 3 <= c[0] <= j + 3]
                for c in inside: used.add(c[0])
                # the fade spans the frames that dim into and out of the black run
                a0 = i
                while a0 > 1 and L[a0 - 1] < L[a0 - 2] - 0.5 and i - a0 < 1.5 * fps: a0 -= 1
                b0 = j
                while b0 < n - 2 and L[b0 + 1] < L[b0 + 2] - 0.5 and b0 - j < 1.5 * fps: b0 += 1
                out.append({'i': (i + j + 1) // 2, 'type': 'fade', 'via': 'black', 'start_i': a0, 'dur': r3((b0 - a0 + 1) / fps), 'strength': r3(min(np.median(lb), np.median(la)))})
            i = j + 1
        else: i += 1
    # cuts (with a zoom check on the frames around them)
    kz = max(2, int(round(0.25 * fps / k)))
    wb = max(3, round(0.4 * fps)); wf = max(6, round(0.9 * fps))
    for c, strength in cuts:
        if c in used: continue
        # a burst of light around the cut (a flash, a light leak): the picture gets much brighter than both shots
        if c - wf >= 0 and c + wf < n:
            seg = L[c - wb:c + wb + 1]; peak = float(seg.max())
            base = max(float(np.median(L[c - wf:c - wb])), float(np.median(L[c + wb:c + wf])))
            if peak >= base + 40:
                pk = c - wb + int(np.argmax(seg)); a0 = pk
                while a0 > c - wb and L[a0 - 1] > base + 10: a0 -= 1
                b0 = pk
                while b0 < c + wb and L[b0 + 1] > base + 10: b0 += 1
                out.append({'i': c, 'type': 'flash', 'start_i': min(a0, c), 'dur': r3((max(b0, c) - min(a0, c) + 1) / fps), 'strength': r3(peak - base)})
                continue
        p = c // k; scales = []
        for a_, b_ in [(q - 1, q) for q in range(max(1, p - kz), p)] + [(q, q + 1) for q in range(p + 1, min(len(S) - 1, p + kz + 1))]:
            s, _, _, r2, mag = flow_fit(S[a_], S[b_])
            if r2 > 0.35 and mag > 0.004: scales.append(s * 30 / (fps / k))
        z = float(np.median(scales)) if len(scales) >= 2 else 0.0
        t = {'i': c, 'type': 'cut', 'dur': 0.0, 'strength': r3(strength)}
        if abs(z) >= 0.012 and len(scales) >= max(2, kz // 2):
            t.update(type='zoom', direction='in' if z > 0 else 'out', rate=r3(z), cut=True)
        out.append(t)
    # dissolves: a straight blend between two different pictures over several frames, with no cut in it
    m = len(S); w = max(2, int(round(0.33 * fps / k)))
    if m > 2 * w + 2:
        D = np.zeros(m - 2 * w, np.float32)                        # D[q] spans frames q .. q + 2w (centre q + w)
        for a0 in range(0, len(D), 2048):
            b0 = min(len(D), a0 + 2048)
            D[a0:b0] = np.abs(S[a0 + 2 * w:b0 + 2 * w].astype(np.int16) - S[a0:b0]).mean((1, 2))
        taken = sorted(t['i'] // k for t in out)
        q = 0
        while q < len(D):
            c = q + w
            lo, hi = max(0, q - w), min(len(D), q + w + 1)
            if D[q] < 14 or D[q] < D[lo:hi].max() or any(abs(c - x) <= w + 2 for x in taken): q += 1; continue
            A, B = S[c - w].astype(np.float32), S[c + w].astype(np.float32); AB = A - B; nn = float((AB * AB).sum())
            if nn < 1e-6: q += 1; continue
            al, rs = [], []
            for j in range(c - w, c + w + 1):
                F = S[j].astype(np.float32); a = float(((F - B) * AB).sum() / nn); al.append(a)
                rs.append(float(np.abs(F - (a * A + (1 - a) * B)).mean()))
            al = np.array(al)
            mono = float(np.corrcoef(np.arange(len(al)), al)[0, 1]) if al.std() > 1e-6 else 0.0
            per = d[max(1, (c - w) * k):(c + w) * k + 1]
            if not (np.mean(rs) <= 0.3 * D[q] and mono <= -0.85 and al.max() - al.min() >= 0.6 and (len(per) == 0 or per.max() <= 0.6 * D[q] + 4)):
                q += 1; continue
            # the two pictures: the frames where the blend starts and ends (alpha of the far window), within 1.5 s and the
            # neighbouring boundaries
            left = max([0] + [x + 2 for x in taken if x < c]); right = min([m - 1] + [x - 2 for x in taken if x > c])
            W = min(int(1.5 * fps / k), c - left, right - c)
            A2, B2 = S[c - W].astype(np.float32), S[c + W].astype(np.float32); AB2 = A2 - B2; nn2 = max(1e-6, float((AB2 * AB2).sum()))
            alf = np.array([float(((S[j].astype(np.float32) - B2) * AB2).sum() / nn2) for j in range(c - W, c + W + 1)])
            inn = np.flatnonzero((alf < 0.95) & (alf > 0.05))
            s0, e0 = (c - W + int(inn[0]), c - W + int(inn[-1])) if len(inn) else (c - w, c + w)
            Ae, Be = S[max(0, s0 - 1)].astype(np.float32), S[min(m - 1, e0 + 1)].astype(np.float32)
            length = min(3.0, max(2 / fps, (e0 - s0 + 1) * k / fps))
            # the pictures hold on both sides (continuous change - a zoom, a morph, fast motion - keeps going)
            h_ = max(2, int(round(0.2 * fps / k))); span = max(1e-3, float(np.abs(Be - Ae).mean()))
            if s0 - 1 - h_ < 0 or e0 + 1 + h_ >= m: q += 1; continue
            if float(np.abs(S[s0 - 1 - h_].astype(np.float32) - Ae).mean()) > 0.5 * span or \
                    float(np.abs(S[e0 + 1 + h_].astype(np.float32) - Be).mean()) > 0.5 * span:
                q += 1; continue
            t = {'i': ((s0 + e0 + 1) // 2) * k, 'type': 'dissolve', 'start_i': s0 * k, 'dur': r3(length), 'strength': r3(D[q])}
            # the same picture moved or zoomed (a slow push, a reframe) is not a blend of two shots
            res_, scale_ = aligned(Ae, Be)
            if res_ is not None and res_ < 0.35 * span:
                if abs(scale_ - 1) < 0.03: q += 1; continue
                t.update(type='zoom', direction='in' if scale_ > 1 else 'out', rate=r3(scale_), cut=False, note='a zoom on the same picture')
                out.append(t); taken.append(c); q += w; continue
            # the middle frame is the start or the end picture moved (handheld, a walk, a tilt): motion, not a blend
            mid = S[(s0 + e0) // 2].astype(np.float32)
            am = float(((mid - Be) * (Ae - Be)).sum() / max(1e-6, float(((Ae - Be) ** 2).sum())))
            y0_, x0_ = mid.shape[0] // 10, mid.shape[1] // 10
            res_blend = float(np.abs(mid - (am * Ae + (1 - am) * Be))[y0_:-y0_ or None, x0_:-x0_ or None].mean())
            moved = [r for r, _ in (aligned(mid, Ae), aligned(mid, Be)) if r is not None]
            if moved and min(moved) <= 1.3 * res_blend + 1.0: q += 1; continue
            # a coherent motion explains the change: a zoom (punch-in, push) or a camera move, not a blend
            fl = [flow_fit(S[j], S[j + 1]) for j in range(c - w, c + w, max(1, w // 4))]
            per30 = 30 / (fps / k)
            sc = float(np.median([f[0] for f in fl])) * per30; r2m = float(np.median([f[3] for f in fl]))
            tr = float(np.median([math.hypot(f[1], f[2]) for f in fl])) * per30
            if abs(sc) >= 0.006 and r2m > 0.4:
                t.update(type='zoom', direction='in' if sc > 0 else 'out', rate=r3(sc), cut=False)
            elif tr >= 0.006:
                q += 1; continue
            flat = [(x, v) for x, v in ((Ae, 'from'), (Be, 'to')) if x.std() < 5]
            if flat:
                lv = float(flat[0][0].mean())
                t.update(type='fade', via='black' if lv < 24 else 'white' if lv > 232 else 'flat colour', side=flat[0][1])
            else:
                # a light or exposure change inside one shot is a gain + offset of the same picture: not a transition
                g = np.polyfit(Ae.ravel(), Be.ravel(), 1); res = float(np.abs(Be - (g[0] * Ae + g[1])).mean())
                if res < 0.25 * max(1e-3, float(np.abs(Be - Ae).mean())): q += 1; continue
            out.append(t); taken.append(c)
            q += w
    out = [t for t in out if 0.2 < t['i'] / fps < dur - 0.2]
    out.sort(key=lambda t: t['i'])
    merged = []
    for t in out:
        if merged and (t['i'] - merged[-1]['i']) / fps < MIN_SHOT:
            if t['type'] != 'cut' and merged[-1]['type'] == 'cut': merged[-1] = t
            continue
        merged.append(t)
    for t in merged:
        i = t.pop('i'); t['t'] = r3(i / fps); t['start'] = r3(t.pop('start_i', i) / fps)
    return merged


def motion_of(V, a, b, cut_frames):
    """Motion energy (mean grey difference per frame at 30 fps, 0-255 scale) and a camera guess for frames [a, b)."""
    d, S, k, fps = V['diffs'], V['small'], V['stride'], V['fps']
    seg = d[a:b].copy()
    for c in cut_frames:
        if a <= c < b: seg[max(0, c - a - 1):c - a + 2] = np.nan
    seg = seg[1:] if len(seg) > 1 else seg
    e = float(np.nanmean(seg)) * 30 / fps if len(seg) and not np.all(np.isnan(seg)) else 0.0
    e = 0.0 if math.isnan(e) else e
    level = 'still' if e < 0.6 else 'low' if e < 2.5 else 'medium' if e < 7 else 'high'
    # camera: flow on pairs ~0.2 s apart (scaled to one frame), away from the cut frames
    pa, pb = a // k + 2, b // k - 2; step = max(1, int(round(0.2 * fps / k)))
    sc, tx, mags = [], [], []
    for q in range(pa, pb - 1, step):
        s, x, y, r2, mag = flow_fit(S[q], S[q + 1])
        per = 30 / (fps / k)
        sc.append(s * per if r2 > 0.3 else 0.0); tx.append(math.hypot(x, y) * per); mags.append(mag * per)
    cam = 'static'
    if sc:
        ms, mt, mm = float(np.median(sc)), float(np.median(tx)), float(np.median(mags))
        if abs(ms) >= 0.0015: cam = 'push in' if ms > 0 else 'pull out'
        elif mt >= 0.004: cam = 'pan / moving'
        elif mm >= 0.006 or level in ('medium', 'high'): cam = 'handheld / subject motion'
    return {'energy': r3(e), 'level': level, 'camera': cam}


# ---------------------------------------------------------------------------------------------------------------
# audio
# ---------------------------------------------------------------------------------------------------------------
SR = 16000
HOP = 256                       # 16 ms
NFFT = 1024


def load_mono(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def audio_features(x):
    """Per 16 ms frame: level (dBFS), spectral flatness (100-6000 Hz), onset flux, tonal stability (similarity of the
    spectrum 128 ms apart). Chunked: memory stays small for long files."""
    n = max(0, (len(x) - NFFT) // HOP + 1)
    if n < 8: return None
    win = np.hanning(NFFT).astype(np.float32)
    freqs = np.fft.rfftfreq(NFFT, 1 / SR); band = (freqs >= 100) & (freqs <= 6000); tb = (freqs >= 100) & (freqs <= 4000)
    db = np.zeros(n, np.float32); flat = np.zeros(n, np.float32); flux = np.zeros(n, np.float32); stab = np.zeros(n, np.float32)
    LAG = 8; hist = None; prev = None; CH = 2048
    for a in range(0, n, CH):
        b = min(n, a + CH)
        idx = (np.arange(a, b)[:, None] * HOP + np.arange(NFFT)[None]).astype(np.int64)
        fr = x[idx] * win
        mag = np.abs(np.fft.rfft(fr, axis=1)).astype(np.float32)
        p = mag[:, band] ** 2 + 1e-12
        rms = np.sqrt((fr ** 2).mean(1) + 1e-12)
        db[a:b] = 20 * np.log10(rms + 1e-9) + 3.01         # sine at full scale = 0 dBFS
        flat[a:b] = np.exp(np.log(p).mean(1)) / p.mean(1)
        lm = np.log1p(100 * mag)
        both = lm if prev is None else np.vstack([prev[None], lm])
        df = np.maximum(0, np.diff(both, axis=0)).sum(1)
        flux[a:b] = np.concatenate([[0.0], df]) if prev is None else df
        prev = lm[-1]
        t = lm[:, tb]; t = t - t.mean(1, keepdims=True); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
        allt = t if hist is None else np.vstack([hist, t])
        off = 0 if hist is None else len(hist)
        sim = (allt[LAG:] * allt[:-LAG]).sum(1) if len(allt) > LAG else np.zeros(0, np.float32)
        full = np.concatenate([np.zeros(LAG, np.float32), sim])        # full[g] = similarity of row g with g - LAG
        stab[a:b] = full[off:off + len(t)]
        hist = allt[-LAG:]
    return {'db': db, 'flat': flat, 'flux': flux, 'stab': stab, 'rate': SR / HOP}


def speech_segments(x):
    try:
        from faster_whisper.vad import VadOptions, get_speech_timestamps
        ts = get_speech_timestamps(x, VadOptions(min_silence_duration_ms=300, speech_pad_ms=60))
        return [(t['start'] / SR, t['end'] / SR) for t in ts]
    except Exception:
        return None


def runs(labels, rate, min_len=0.4):
    """run-length segments of a per-frame label list, short runs folded into their neighbour"""
    segs = []
    for i, l in enumerate(labels):
        if segs and segs[-1][0] == l: segs[-1][2] = i + 1
        else: segs.append([l, i, i + 1])
    changed = True
    while changed and len(segs) > 1:
        changed = False
        for j, s in enumerate(segs):
            if (s[2] - s[1]) / rate < min_len:
                k = j - 1 if j > 0 and (j == len(segs) - 1 or segs[j - 1][2] - segs[j - 1][1] >= segs[j + 1][2] - segs[j + 1][1]) else j + 1
                if k == j - 1: segs[k][2] = s[2]
                else: segs[k][1] = s[1]
                segs.pop(j); changed = True
                break
        out = []
        for s in segs:
            if out and out[-1][0] == s[0]: out[-1][2] = s[2]
            else: out.append(s)
        segs = out
    return [{'label': l, 's': r3(a / rate), 'e': r3(b / rate)} for l, a, b in segs]


def beat_grid(flux, rate, dur, active):
    """Tempo and beat times when the onset envelope is periodic (70-180 BPM); None otherwise."""
    env = flux.astype(np.float64) * active
    if len(env) < rate * 6 or env.std() < 1e-6: return None
    env = env - np.convolve(env, np.ones(int(rate)) / int(rate), 'same'); env = np.maximum(env, 0)
    e = env - env.mean()
    nfft = 1 << int(math.ceil(math.log2(2 * len(e))))
    ac = np.fft.irfft(np.abs(np.fft.rfft(e, nfft)) ** 2)[:len(e)]
    if ac[0] <= 0: return None
    ac /= ac[0]
    lo, hi = int(rate * 60 / 180), int(rate * 60 / 70)
    if hi >= len(ac) - 1: return None
    seg = ac[lo:hi + 1]; k = int(np.argmax(seg)) + lo; peak = float(ac[k])
    # parabolic refinement of the lag
    y0, y1, y2 = ac[k - 1], ac[k], ac[k + 1]; den = y0 - 2 * y1 + y2
    lag = k + (0.5 * (y0 - y2) / den if abs(den) > 1e-12 else 0.0)
    clarity = peak / (float(np.median(np.abs(seg))) + 1e-6)
    if peak < 0.12 or clarity < 2.5: return {'periodic': False, 'strength': r3(peak)}
    period = lag / rate
    # phase: the offset whose comb sums the most envelope
    best, phase = -1.0, 0.0
    for off in np.arange(0, period, 1 / rate):
        idx = np.round((np.arange(off, dur, period)) * rate).astype(int); idx = idx[idx < len(env)]
        s = float(env[idx].sum())
        if s > best: best, phase = s, float(off)
    beats = [r3(t) for t in np.arange(phase, dur, period)]
    return {'periodic': True, 'bpm': round(60 / period, 1), 'strength': r3(peak), 'first': r3(phase), 'period': r3(period),
            'beats': beats[:400]}


def analyze_audio(path, dur, log=print):
    from . import master
    x = load_mono(path)
    if len(x) < SR // 2: return {'present': False}
    peak = float(np.abs(x).max()) if len(x) else 0.0
    try: lufs, tp = master.measure(path)
    except Exception: lufs, tp = None, None
    F = audio_features(x)
    if F is None or peak < 1e-4: return {'present': True, 'silent': True, 'loudness_lufs': lufs, 'true_peak_db': tp}
    rate = F['rate']; nfr = len(F['db'])
    t_of = lambda i: i / rate
    act = F['db'] > -50
    sp = speech_segments(x)
    speech = np.zeros(nfr, bool)
    for a, b in sp or []: speech[int(a * rate):int(math.ceil(b * rate))] = True
    tonal = act & (F['stab'] > 0.85) & (F['flat'] < 0.25)
    # labels per frame: silence / speech / tonal (music-like, sustained) / other (noise, effects, unpitched)
    lab = np.where(~act, 'silence', np.where(speech, 'speech', np.where(tonal, 'tonal', 'other')))
    timeline = runs(list(lab), rate, 0.4)
    voice_ratio = float(speech.mean())
    ns = act & ~speech
    tonal_ns = float(tonal[ns].mean()) if ns.any() else 0.0
    # a bed under the voice: inside speech, the quietest 20 % of frames per second stay loud and tonal
    bed = None
    if speech.sum() > rate * 3:
        lows, ton = [], []
        for s0 in range(0, nfr, int(rate)):
            m = speech[s0:s0 + int(rate)]
            if m.sum() < rate * 0.5: continue
            dbs = F['db'][s0:s0 + int(rate)][m]; q = np.quantile(dbs, 0.2)
            lows.append(q); ton.append(float(tonal[s0:s0 + int(rate)][m & (F['db'][s0:s0 + int(rate)] <= q + 3)].mean()))
        if lows: bed = bool(np.median(lows) > -40 and np.median(ton) > 0.35)
    bg = beat_grid(F['flux'], rate, dur, act.astype(np.float64))
    tonal_total = float(tonal.mean())
    music_score = 0.0
    music_score += min(1.0, tonal_ns / 0.5) * min(1.0, float(ns.mean()) / 0.2) * 0.5
    music_score += 0.3 if bed else 0.0
    music_score += 0.3 if (bg and bg.get('periodic') and float(act.mean()) > 0.6) else 0.0
    music_score += min(0.2, tonal_total)
    music = {'present': music_score >= 0.35, 'confidence': 'high' if music_score >= 0.65 else 'medium' if music_score >= 0.35 else 'low',
             'score': r3(music_score), 'tonal_ratio': r3(tonal_total), 'tonal_outside_speech': r3(tonal_ns), 'bed_under_voice': bed}
    # strong sound hits: onset peaks well above the local level with a level jump
    fl = F['flux']; w = int(rate)
    med = np.array([np.median(fl[max(0, i - w):i + w]) for i in range(0, nfr, 4)]).repeat(4)[:nfr]
    mad = np.array([np.median(np.abs(fl[max(0, i - w):i + w] - med[i])) for i in range(0, nfr, 4)]).repeat(4)[:nfr]
    hits = []; last = -1e9
    gap = int(0.08 * rate)
    for i in range(2, nfr - 3):
        if fl[i] < fl[i - 1] or fl[i] < fl[i + 1]: continue
        thr = med[i] + 6 * (mad[i] + 1e-3)
        if fl[i] < thr: continue
        jump = float(F['db'][i:i + 3].max() - F['db'][max(0, i - 4):i - 1].mean())
        if jump < 6 or F['db'][i:i + 3].max() < -35: continue
        if i - last < gap: continue
        last = i
        hits.append({'t': r3(t_of(i)), 'strength': r3(fl[i] / (thr + 1e-6)), 'jump_db': round(jump, 1), 'in_speech': bool(speech[i])})
    strong = [h for h in hits if not h['in_speech']]
    effects = {'present': len(strong) >= 2 or any(h['strength'] >= 2.5 for h in strong), 'hits_outside_speech': len(strong),
               'note': 'a hit inside speech may be a plosive or a word onset'}
    hits = sorted(sorted(hits, key=lambda h: -h['strength'])[:60], key=lambda h: h['t'])
    return {'present': True, 'loudness_lufs': lufs, 'true_peak_db': tp,
            'voice': {'present': voice_ratio > 0.08, 'ratio': r3(voice_ratio), 'segments': [[r3(a), r3(b)] for a, b in (sp or [])][:300],
                      'vad': sp is not None},
            'music': music, 'effects': effects, 'beat': bg, 'hits': hits, 'timeline': timeline[:400]}


# ---------------------------------------------------------------------------------------------------------------
# structure (heuristic): a pure function of the analysis
# ---------------------------------------------------------------------------------------------------------------
def structure(R):
    dur = R['video']['duration'] if R.get('video') else R['audio_only']['duration']
    shots = R.get('shots') or [{'n': 1, 's': 0.0, 'e': dur}]
    cuts = [t['t'] for t in R.get('transitions') or []]
    A = R.get('audio') or {}
    speech = (A.get('voice') or {}).get('segments') or []
    words = ((R.get('transcript') or {}).get('words')) or []
    pauses = [(speech[i][1], speech[i + 1][0]) for i in range(len(speech) - 1) if speech[i + 1][0] - speech[i][1] >= 0.25]
    if words:
        pauses += [(words[i]['e'], words[i + 1]['s']) for i in range(len(words) - 1) if words[i + 1]['s'] - words[i]['e'] >= 0.35]
    text_changes = (R.get('text') or {}).get('changes') or []
    hits = [h['t'] for h in A.get('hits') or [] if h['strength'] >= 1.5]

    def shot_at(t):
        return next((s for s in shots if s['s'] <= t < s['e']), shots[-1])

    def candidates(lo, hi):
        c = {}
        for t in cuts:
            if lo < t < hi: c[r3(t)] = c.get(r3(t), 0) + 1.0
        for a, b in pauses:
            m = (a + b) / 2
            if lo < m < hi: c[r3(m)] = c.get(r3(m), 0) + min(1.5, b - a) + 0.2
        return c

    # hook: the first boundary between 1.2 s and min(5, 25 % of the video), nearest 3 s
    hook_end = None
    lim = min(5.0, max(1.5, 0.25 * dur))
    cand = candidates(1.2, lim)
    if cand: hook_end = min(cand, key=lambda t: abs(t - 3.0) - 0.4 * cand[t])
    if hook_end is None: hook_end = r3(min(3.0, 0.15 * dur))
    # close: the last shot when it starts in the last 25 % and lasts >= 1 s, else the last boundary in the last 1.5-8 s
    last = shots[-1]; close_start = None
    if len(shots) > 1 and last['s'] >= 0.75 * dur and last['e'] - last['s'] >= 1.0 and last['s'] > hook_end + 2: close_start = last['s']
    if close_start is None:
        c2 = candidates(max(hook_end + 2, dur - 8), dur - 1.5)
        if c2: close_start = max(c2, key=lambda t: c2[t] + 0.05 * t)
    if close_start is None: close_start = r3(max(hook_end + 1, dur - min(4.0, 0.15 * dur)))
    close_start = max(close_start, hook_end)
    # body sections: the strongest boundaries, sections of ~8-15 s
    body = close_start - hook_end
    K = max(1, min(8, int(round(body / 11)))) if body > 6 else 1
    cand = candidates(hook_end + 2, close_start - 2)
    pal = {s['n']: s.get('palette') or [] for s in shots}
    def colour_jump(t):
        a, b = shot_at(t - 0.05), shot_at(t + 0.05)
        if a is b or not pal.get(a['n']) or not pal.get(b['n']): return 0.0
        ca = np.array([int(pal[a['n']][0]['hex'][i:i + 2], 16) for i in (1, 3, 5)], float)
        cb = np.array([int(pal[b['n']][0]['hex'][i:i + 2], 16) for i in (1, 3, 5)], float)
        return float(np.abs(ca - cb).mean() / 255)
    def kind_change(t):
        a, b = shot_at(t - 0.05), shot_at(t + 0.05)
        return 0.5 if a is not b and a.get('kind') != b.get('kind') else 0.0
    scored = sorted(((cand[t] + 1.5 * colour_jump(t) + kind_change(t) + (0.3 if any(abs(h - t) < 0.15 for h in hits) else 0), t) for t in cand), reverse=True)
    space = max(3.0, body / (2 * K)); chosen = []
    for sc, t in scored:
        if len(chosen) >= K - 1: break
        if all(abs(t - c) >= space for c in chosen + [hook_end, close_start]): chosen.append(t)
    bounds = [0.0, hook_end] + sorted(chosen) + [close_start, dur]
    bounds = [b for i, b in enumerate(bounds) if i == 0 or b - bounds[i - 1] > 0.05]

    def part(a, b, role):
        inside = [s for s in shots if s['e'] > a + 0.01 and s['s'] < b - 0.01]
        n_cuts = sum(1 for t in cuts if a < t < b)
        sp = sum(max(0.0, min(b, y) - max(a, x)) for x, y in speech)
        kinds = {}
        for s in inside:
            k = s.get('kind') or 'unknown'; kinds[k] = kinds.get(k, 0) + max(0.0, min(b, s['e']) - max(a, s['s']))
        lv = [s.get('motion', {}).get('energy', 0) for s in inside]
        p = {'role': role, 'start': r3(a), 'end': r3(b), 'dur': r3(b - a), 'shots': len(inside), 'cuts': n_cuts,
             'cuts_per_min': r3(n_cuts / max(1e-3, b - a) * 60), 'speech_ratio': r3(sp / max(1e-3, b - a)),
             'shot_kinds': {k: r3(v / max(1e-3, b - a)) for k, v in sorted(kinds.items(), key=lambda kv: -kv[1])},
             'motion': r3(np.mean(lv)) if lv else None, 'text_changes': sum(1 for t in text_changes if a <= t < b),
             'sound_hits': sum(1 for t in hits if a <= t < b)}
        if words:
            nw = sum(1 for w in words if a <= w['s'] < b); p['words'] = nw; p['words_per_min'] = r3(nw / max(1e-3, b - a) * 60)
        first = inside[0] if inside else None
        if first and first.get('palette'): p['colour'] = first['palette'][0]['hex']
        return p

    parts = []
    for i in range(len(bounds) - 1):
        role = 'hook' if i == 0 else 'close' if i == len(bounds) - 2 else f'section {i}'
        parts.append(part(bounds[i], bounds[i + 1], role))
    if len(parts) == 1: parts[0]['role'] = 'whole'
    # a one-line pattern a model can read at a glance
    kinds = {}
    for s in shots: kinds[s.get('kind') or 'unknown'] = kinds.get(s.get('kind') or 'unknown', 0) + s['e'] - s['s']
    mus = (A.get('music') or {}); vo = (A.get('voice') or {})
    pat = [', '.join(f"{k} {round(100 * v / max(1e-3, dur))} %" for k, v in sorted(kinds.items(), key=lambda kv: -kv[1]))]
    pc = R.get('pacing') or {}
    if pc.get('cuts'): pat.append(f"a cut every {pc['shot_mean']} s on average ({pc['cuts_per_min']} per minute)")
    elif R.get('video'): pat.append('one continuous shot')
    if A.get('present'):
        pat.append(('voice ' + f"{round(100 * vo.get('ratio', 0))} %") if vo.get('present') else 'no voice')
        pat.append('music likely' + (' (a bed under the voice)' if mus.get('bed_under_voice') else '') if mus.get('present') else 'no clear music')
        if (A.get('beat') or {}).get('periodic'): pat.append(f"beat ~{A['beat']['bpm']} BPM")
        if (A.get('effects') or {}).get('present'): pat.append(f"{A['effects']['hits_outside_speech']} sound hits outside speech")
    if (R.get('text') or {}).get('captions_likely'): pat.append('burned-in captions likely')
    return {'heuristic': True, 'basis': 'shot boundaries, speech pauses (VAD / words), palette and shot-kind changes, sound hits, text changes',
            'pattern': '; '.join(p for p in pat if p), 'parts': parts, 'beats': [r3(b) for b in bounds[1:-1]]}


# ---------------------------------------------------------------------------------------------------------------
# drawing: contact sheet
# ---------------------------------------------------------------------------------------------------------------
def _font(size):
    from PIL import ImageFont
    try:
        f = ImageFont.truetype(str(FONTS / 'Inter.ttf'), int(size))
        try: f.set_variation_by_axes([24, 640])
        except Exception: pass
        return f
    except Exception:
        return ImageFont.load_default()


def contact_sheet(samples, rate, dur, shots, out, portrait):
    """Tiles at a regular step with their time; a tile where a new shot starts gets a yellow bar and the shot number."""
    from PIL import Image, ImageDraw
    if not samples: return None
    step = next((s for s in (0.5, 1, 2, 3, 4, 5, 6, 10, 15, 20, 30, 45, 60) if dur / s <= 48), math.ceil(dur / 48))
    times = list(np.arange(0, dur, step))
    cols = 8 if portrait else 6; tw = 135 if portrait else 200
    first = Image.open(samples[0]); th = int(round(tw * first.height / first.width)); first.close()
    rows = math.ceil(len(times) / cols)
    sheet = Image.new('RGB', (cols * tw, rows * th), (0, 0, 0)); dr = ImageDraw.Draw(sheet); f = _font(14)
    for j, t in enumerate(times):
        k = min(len(samples) - 1, int(round(t * rate)))
        with Image.open(samples[k]) as im: tile = im.convert('RGB').resize((tw, th))
        x, y = (j % cols) * tw, (j // cols) * th; sheet.paste(tile, (x, y))
        new = [s for s in shots if t - step < s['s'] <= t + 1e-6 and s['s'] > 0] if j else [shots[0]]
        lab = f'{int(t // 60)}:{t % 60:04.1f}' + (f"  #{new[-1]['n']}" if new else '')
        if new: dr.rectangle([x, y, x + 4, y + th], fill=(255, 214, 10))
        bw = dr.textlength(lab, font=f) + 8
        dr.rectangle([x + 6, y + 3, x + 6 + bw, y + 21], fill=(0, 0, 0)); dr.text((x + 10, y + 4), lab, font=f, fill=(255, 214, 10) if new else (235, 235, 235))
    sheet.save(out, quality=82)
    return step


# ---------------------------------------------------------------------------------------------------------------
# entry points
# ---------------------------------------------------------------------------------------------------------------
def analyze_image(path, out, R):
    from PIL import Image
    t0 = time.perf_counter()
    rgb = read_rgb(path); H, W = rgb.shape[:2]; ppl = faces(rgb)
    g = math.gcd(W, H)
    small = np.asarray(Image.fromarray(rgb).resize((max(1, round(160 * W / max(W, H))), max(1, round(160 * H / max(W, H))))))
    prev = Image.fromarray(rgb); k = min(1.0, 1024 / max(W, H))
    if k < 1: prev = prev.resize((round(W * k), round(H * k)), Image.LANCZOS)
    prev.save(out / 'preview.jpg', quality=85)
    R.update(kind='image', image={'width': W, 'height': H, 'aspect': f'{W // g}:{H // g}' if max(W // g, H // g) <= 64 else r3(W / H),
                                  'orientation': 'portrait' if H > W else 'landscape' if W > H else 'square'},
             palette={'overall': dominant_colours(small.reshape(-1, 3)), 'look': look_of(small)},
             layout=regions(rgb), text={'boxes': text_boxes(rgb, avoid=(ppl or {}).get('boxes'))}, people=ppl, preview='preview.jpg',
             preview_size=list(prev.size), timings={'total': r3(time.perf_counter() - t0)})
    return R


def analyze_video(path, out, info, R, opts):
    from PIL import Image
    times = {}; t0 = time.perf_counter(); dur = float(info['dur'])
    if dur > MAX_SECONDS: raise MediaError(f'This reference is {dur / 60:.1f} minutes long: at most {MAX_SECONDS // 60} minutes are analysed. Cut the part you want to adapt first.')
    rate = max(1.0, min(4.0, SAMPLES_MAX / max(dur, 1e-3)))
    sdir = out / 'samples'
    progress(2, 'reading the video')
    audio_box = {}
    def run_audio():
        try: audio_box['a'] = analyze_audio(path, dur) if info.get('has_audio') else {'present': False}
        except Exception as ex: audio_box['a'] = {'present': bool(info.get('has_audio')), 'error': str(ex)[:200]}
        audio_box['t'] = time.perf_counter() - t0
    th = threading.Thread(target=run_audio, daemon=True); th.start()
    V = decode_pass(path, info, sdir, rate, lambda f: progress(2 + 58 * f, 'reading the video'))
    times['decode'] = time.perf_counter() - t0
    fps = V['fps']; n = len(V['diffs']); dur_v = min(dur, n / fps)
    progress(62, 'finding shots and transitions')
    t1 = time.perf_counter()
    trans = transitions(V, dur_v)
    times['transitions'] = time.perf_counter() - t1
    bounds = [0.0] + [t['t'] for t in trans] + [r3(dur_v)]
    samples = sorted(sdir.glob('s_*.jpg'))
    sample_t = [i / rate for i in range(len(samples))]
    progress(70, 'keyframes, palettes, faces and text')
    t1 = time.perf_counter()
    (out / 'shots').mkdir(exist_ok=True)
    for f in (out / 'shots').glob('shot_*.jpg'): f.unlink()
    shots = []; cut_frames = [int(round(t['t'] * fps)) for t in trans]
    all_px = []
    for i in range(len(bounds) - 1):
        s, e = bounds[i], bounds[i + 1]; mid = (s + e) / 2
        inside = [k for k, t in enumerate(sample_t) if s + 0.04 <= t < e - 0.04]
        key = min(inside, key=lambda k: abs(sample_t[k] - mid)) if inside else None
        kf = out / 'shots' / f'shot_{i + 1:03d}.jpg'
        if key is not None: shutil.copyfile(samples[key], kf); kt = sample_t[key]
        else: grab(path, mid, kf, SAMPLE_LONG, info); kt = mid
        rgb = read_rgb(kf)
        px = []
        for k in (inside[::max(1, len(inside) // 5)][:5] if inside else []):
            with Image.open(samples[k]) as im: px.append(np.asarray(im.convert('RGB').resize((48, max(1, round(48 * im.height / im.width))))).reshape(-1, 3))
        if not px: px = [np.asarray(Image.fromarray(rgb).resize((48, max(1, round(48 * rgb.shape[0] / rgb.shape[1]))))).reshape(-1, 3)]
        px = np.concatenate(px); w_ = min(len(px), int(2000 * max(0.2, e - s))); all_px.append(px[::max(1, len(px) // max(1, w_))])
        fc = faces(rgb)
        kind = 'unknown' if fc is None else 'talking head' if fc.get('count') and fc['h'] >= 0.12 else 'person' if fc.get('count') else 'no person'
        shot = {'n': i + 1, 's': r3(s), 'e': r3(e), 'dur': r3(e - s), 'transition_in': None if i == 0 else {k: v for k, v in trans[i - 1].items() if k != 't'},
                'keyframe': f'shots/{kf.name}', 'keyframe_t': r3(kt), 'palette': dominant_colours(px, k=5)[:5],
                'motion': motion_of(V, int(round(s * fps)), int(round(e * fps)), cut_frames), 'faces': fc, 'kind': kind,
                'text_boxes': text_boxes(rgb, 8, avoid=(fc or {}).get('boxes'))}
        shots.append(shot)
    times['shots'] = time.perf_counter() - t1
    # on-screen text across the samples: a caption band and how often text changes
    progress(84, 'on-screen text')
    t1 = time.perf_counter()
    grid = (18, 32); masks = []; band = np.zeros(20); centred = 0; with_text = 0
    stride_s = max(1, len(samples) // 240)
    for k in range(0, len(samples), stride_s):
        with Image.open(samples[k]) as im: rgb = np.asarray(im.convert('RGB').resize((360, round(360 * im.height / im.width))) if im.width >= im.height else im.convert('RGB').resize((round(360 * im.width / im.height), 360)))
        sh_ = next((x for x in shots if x['s'] <= sample_t[k] < x['e']), shots[-1])
        bx = text_boxes(rgb, 12, avoid=(sh_.get('faces') or {}).get('boxes')); m = np.zeros(grid, bool)
        for x, y, w, h in bx:
            m[int(y * grid[0]):max(int(y * grid[0]) + 1, int(math.ceil((y + h) * grid[0]))), int(x * grid[1]):max(int(x * grid[1]) + 1, int(math.ceil((x + w) * grid[1])))] = True
            if 0.3 <= x + w / 2 <= 0.7 and y > 0.45: band[min(19, int((y + h / 2) * 20))] += 1; centred += 1
        if bx: with_text += 1
        masks.append((sample_t[k], m))
    changes = []
    for (ta, ma), (tb, mb) in zip(masks, masks[1:]):
        if any(ta < c <= tb for c in bounds[1:-1]): continue
        x = np.logical_xor(ma, mb).sum(); u = np.logical_or(ma, mb).sum()
        if x >= 0.006 * ma.size and x >= 0.3 * max(1, u): changes.append(r3(tb))
    nmask = max(1, len(masks)); bi = int(np.argmax(band))
    captions = bool(band[bi] + (band[bi - 1] if bi else 0) + (band[bi + 1] if bi < 19 else 0) >= 0.4 * nmask)
    text = {'frames_with_text': r3(with_text / nmask), 'captions_likely': captions, 'caption_band_y': r3((bi + 0.5) / 20) if captions else None,
            'changes_per_min': r3(len(changes) / max(1e-3, dur_v) * 60), 'changes': changes[:300],
            'note': 'text areas are found from stroke patterns, not read (no OCR): look at the keyframes for the words and the type'}
    times['text'] = time.perf_counter() - t1
    progress(90, 'contact sheet')
    t1 = time.perf_counter()
    portrait = info['w'] <= info['h']
    step = contact_sheet(samples, rate, dur_v, shots, out / 'contact.jpg', portrait)
    times['sheet'] = time.perf_counter() - t1
    th.join()
    A = audio_box.get('a') or {'present': False}
    times['audio'] = audio_box.get('t', 0.0)
    lengths = np.array([s['dur'] for s in shots])
    nc = len(trans)
    thirds = []
    for j in range(3):
        a, b = j * dur_v / 3, (j + 1) * dur_v / 3
        thirds.append(r3(sum(1 for t in trans if a <= t['t'] < b) / max(1e-3, b - a) * 60))
    types = {}
    for t in trans: types[t['type']] = types.get(t['type'], 0) + 1
    pacing = {'cuts': nc, 'cuts_per_min': r3(nc / max(1e-3, dur_v) * 60), 'shot_mean': r3(lengths.mean()), 'shot_median': r3(np.median(lengths)),
              'shot_min': r3(lengths.min()), 'shot_max': r3(lengths.max()), 'regularity_cv': r3(lengths.std() / max(1e-3, lengths.mean())),
              'cuts_per_min_by_third': thirds, 'transition_types': types}
    allp = np.concatenate(all_px) if all_px else np.zeros((0, 3))
    g = math.gcd(int(info['w']), int(info['h']))
    R.update(kind='video', video={'duration': r3(dur_v), 'width': int(info['w']), 'height': int(info['h']), 'fps': r3(fps),
                                  'aspect': f"{info['w'] // g}:{info['h'] // g}" if max(info['w'] // g, info['h'] // g) <= 64 else r3(info['w'] / info['h']),
                                  'orientation': 'portrait' if info['h'] > info['w'] else 'landscape' if info['w'] > info['h'] else 'square',
                                  'has_audio': bool(info.get('has_audio')), 'frames': n},
             shots=shots, transitions=trans, pacing=pacing,
             palette={'overall': dominant_colours(allp, k=6), 'look': look_of(allp.reshape(1, -1, 3).astype(np.uint8)) if len(allp) else None},
             text=text, audio=A, contact_sheet='contact.jpg' if step else None, contact_step=step, sample_rate=r3(rate))
    shutil.rmtree(sdir, ignore_errors=True)
    times['total'] = time.perf_counter() - t0
    R['timings'] = {k: r3(v) for k, v in times.items()}
    return R


def analyze_audio_only(path, info, R):
    t0 = time.perf_counter(); dur = float(info['dur'])
    if dur > MAX_SECONDS: raise MediaError(f'This reference is {dur / 60:.1f} minutes long: at most {MAX_SECONDS // 60} minutes are analysed.')
    R.update(kind='audio', audio_only={'duration': r3(dur)}, audio=analyze_audio(path, dur))
    R['timings'] = {'total': r3(time.perf_counter() - t0)}
    return R


def add_transcript(path, out, R, model, lang):
    from . import analyze as AN
    t0 = time.perf_counter(); wav = out / '.audio16k.wav'
    try:
        AN.extract_audio(str(path), str(wav))
        tr, words = AN.transcribe(wav, model, lang, 'auto', log=lambda *a, **k: None,
                                  on_piece=lambda segs, ws, done, total: progress(min(99, 100 * done / max(1e-3, total)), f'transcribing {done:.0f}s / {total:.0f}s'))
    finally:
        wav.unlink(missing_ok=True)
    R['transcript'] = {'language': tr.get('language'), 'prob': tr.get('prob'), 'model': model,
                       'words': [{'w': w['w'], 's': r3(w['s']), 'e': r3(w['e'])} for w in words]}
    R.setdefault('timings', {})['transcript'] = r3(time.perf_counter() - t0)


def grab(path, t, dest, width, info=None):
    """One exact frame at t (accurate seek), `width` px on the long side, JPEG."""
    portrait = info is None or info['w'] <= info['h']
    scale = f'scale=-2:{width}' if portrait else f'scale={width}:-2'
    pre = (source_filters(info, tonemap=False) + ',') if info else ''
    tm = (',' + tonemap_chain(info)) if info and info.get('hdr') else ''
    for at in (t, t - 0.1, t - 0.3):          # the container may end a little before its stated length
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{max(0.0, at):.3f}', '-i', str(path), '-frames:v', '1', '-an',
                        '-vf', f'{pre}{scale}{tm},format=yuvj420p', '-q:v', '4', str(dest)], capture_output=True)
        if Path(dest).exists(): return
    raise MediaError(f'no frame at {t:.2f} s')


def frames(path, out, times, width):
    info = probe(path)
    if info.get('audio_only'): raise MediaError('an audio file has no frames')
    width = int(max(160, min(1080, width)))
    fd = out / 'frames'; fd.mkdir(parents=True, exist_ok=True); res = []
    for t in times[:MAX_FRAMES]:
        t = max(0.0, min(float(t), float(info['dur']) - 1 / max(1.0, info['fps'])))
        dest = fd / f'f_{t:.3f}_w{width}.jpg'
        if not dest.exists(): grab(path, t, dest, width, info)
        res.append({'t': r3(t), 'file': f'frames/{dest.name}'})
    return res


def analyze(path, out, transcribe=False, model='small', lang=None, sha=None, force=False):
    path = Path(path); out = Path(out); out.mkdir(parents=True, exist_ok=True)
    sha = sha or sha256_of(path)
    jf = out / 'reference.json'
    R = None
    if jf.exists() and not force:
        try:
            R = json.loads(jf.read_text(encoding='utf-8'))
            if R.get('version') != VERSION or R.get('sha256') != sha: R = None
        except ValueError:
            R = None
    cached = R is not None
    if R is None:
        R = {'version': VERSION, 'sha256': sha, 'file': {'name': path.name, 'bytes': path.stat().st_size}, 'transcript': None,
             'heuristics': HEURISTIC_NOTE}
        if path.suffix.lower() in IMAGE_EXT:
            analyze_image(path, out, R)
        else:
            info = probe(path)
            if info.get('audio_only'): analyze_audio_only(path, info, R)
            else: analyze_video(path, out, info, R, {})
    if transcribe and R['kind'] != 'image' and not R.get('transcript'):
        if not ((R.get('audio') or {}).get('present')): R['transcript'] = {'language': None, 'words': [], 'note': 'no audio'}
        else: add_transcript(path, out, R, model, lang)
        cached = False
    if R['kind'] != 'image': R['structure'] = structure(R)
    if not cached: save_json(jf, R)
    return R, cached


def main():
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('file'); ap.add_argument('out')
    ap.add_argument('--transcribe', action='store_true'); ap.add_argument('--model', default='small'); ap.add_argument('--lang')
    ap.add_argument('--sha'); ap.add_argument('--force', action='store_true')
    ap.add_argument('--frames', help='comma-separated seconds: exact frames instead of the analysis')
    ap.add_argument('--width', type=int, default=SAMPLE_LONG)
    a = ap.parse_args()
    if a.frames is not None:
        ts = [float(x) for x in a.frames.split(',') if x.strip()]
        if not ts or len(ts) > MAX_FRAMES: raise SystemExit(f'--frames: 1 to {MAX_FRAMES} times')
        res = frames(a.file, Path(a.out), ts, a.width)
        print('\n'.join(f"{f['t']:8.3f}  {f['file']}" for f in res))
        emit('result', ok=True, frames=res); return
    t0 = time.perf_counter()
    R, cached = analyze(a.file, a.out, a.transcribe, a.model, a.lang, a.sha, a.force)
    el = time.perf_counter() - t0
    if R['kind'] == 'video':
        print(f"{R['video']['duration']} s, {len(R['shots'])} shots, cuts at {', '.join(str(t['t']) + ' ' + t['type'] for t in R['transitions'])}")
        print(f"structure: {R['structure']['pattern']}")
    print(f"{'cached' if cached else 'analysed'} in {el:.2f}s -> {Path(a.out) / 'reference.json'}")
    emit('result', ok=True, cached=cached, kind=R['kind'], out=str(Path(a.out) / 'reference.json'), seconds=r3(el))


if __name__ == '__main__':
    run_cli(main)
