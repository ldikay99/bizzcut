"""Synthetic green / blue screen plates with a known matte, and the chroma keyer measured against it.

    python tools/chroma_plates.py bench [--w 1080] [--frames 6] [--screen green|blue] [--codec] [--json out.json]
    python tools/chroma_plates.py video <out.mp4> [--w 1080] [--seconds 4] [--screen green]

A plate is a person-like shape (head, neck, shoulders, an arm whose hand moves with motion blur), hair strands with
partial alpha around the head, a saturated green object held in the hand and a green patch on the shirt (the person
matte has to fill both), green spill on the subject (stronger near the edges, a bounce on one side), and a screen with
uneven light (a falloff, a hot spot, creases). Everything is drawn from a seed, so the same frame is the same pixels.

bench keys each frame with studio.chroma and reports, against the true matte:
  SAD    sum of |alpha - true| / 1000 (whole frame, at the frame's size)
  MSE    mean squared alpha error x 1000
  Grad   sum of (|grad alpha| - |grad true|)^2 / 1000 (gaussian derivatives, sigma 1.4)
  Comp   PSNR of the composite on a new background against the true foreground composited there
and the time per frame. --codec runs the frames through H.264 4:2:0 (crf 18) first, like real footage.
"""
import argparse, json, math, os, subprocess, sys, tempfile, time
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def _smooth_mask(shape, draw, ss=4):
    """anti-aliased mask: drawn at ss x and averaged down"""
    H, W = shape
    big = np.zeros((H * ss, W * ss), np.uint8); draw(big, ss)
    return cv2.resize(big.astype(np.float32) / 255, (W, H), interpolation=cv2.INTER_AREA)


def plate(W=1080, H=1920, t=0.0, screen='green', seed=7):
    """(image float32 0-1, true alpha, true foreground colour, person matte as a segmenter would give it)"""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); u, v = xx / W, yy / H
    # ---- the screen: base colour, light falloff, a hot spot, creases, a slight hue drift
    base = np.array([0.17, 0.63, 0.27] if screen == 'green' else [0.10, 0.27, 0.78], np.float32)
    light = 0.62 + 0.5 * (1 - u) * 0.8 + 0.18 * np.exp(-(((u - 0.75) / 0.18) ** 2 + ((v - 0.2) / 0.12) ** 2))
    light *= 1 - 0.25 * (v ** 2)
    crease = 0.06 * np.sin(u * 23 + v * 7 + 1.3) * np.exp(-((v - 0.55) / 0.25) ** 2) + 0.04 * np.sin(u * 5 - v * 31)
    B = base[None, None] * (light + crease)[..., None]
    B[..., 0] += 0.03 * v; B[..., 2] += 0.02 * u
    B = np.clip(B, 0, 1).astype(np.float32)
    # ---- the person: head, neck, shoulders, torso, an arm with a hand that moves (motion blur)
    cx = W * (0.5 + 0.03 * math.sin(t * 1.3)); hy = H * 0.33
    def body(img, ss):
        k = ss
        cv2.ellipse(img, (int(cx * k), int(hy * k)), (int(W * 0.13 * k), int(H * 0.095 * k)), 0, 0, 360, 255, -1, cv2.LINE_AA)
        cv2.rectangle(img, (int((cx - W * 0.055) * k), int((hy + H * 0.06) * k)), (int((cx + W * 0.055) * k), int((hy + H * 0.14) * k)), 255, -1)
        pts = np.array([[cx - W * 0.33, H * 1.01], [cx - W * 0.30, hy + H * 0.17], [cx - W * 0.12, hy + H * 0.125],
                        [cx + W * 0.12, hy + H * 0.125], [cx + W * 0.30, hy + H * 0.17], [cx + W * 0.33, H * 1.01]]) * k
        cv2.fillPoly(img, [pts.astype(np.int32)], 255, cv2.LINE_AA)
    torso = _smooth_mask((H, W), body)
    hx = cx + W * (0.36 + 0.06 * math.sin(t * 4.0)); hand_y = H * 0.7
    def arm(img, ss):
        k = ss
        cv2.line(img, (int((cx + W * 0.25) * k), int((hy + H * 0.2) * k)), (int(hx * k), int(hand_y * k)), 255, int(W * 0.075 * k), cv2.LINE_AA)
        cv2.circle(img, (int(hx * k), int(hand_y * k)), int(W * 0.05 * k), 255, -1, cv2.LINE_AA)
    arm_m = _smooth_mask((H, W), arm)
    blur = int(W * 0.035) | 1                                          # the hand moves: horizontal motion blur
    arm_m = cv2.blur(arm_m, (blur, 1))
    def mug(img, ss):
        k = ss
        cv2.rectangle(img, (int((hx - W * 0.05) * k), int((hand_y - H * 0.075) * k)), (int((hx + W * 0.04) * k), int((hand_y - H * 0.02) * k)), 255, -1)
    mug_m = _smooth_mask((H, W), mug)
    # ---- hair: strands around the top of the head with partial alpha, plus a fuzzy halo
    hair = np.zeros((H, W), np.float32)
    for i in range(140):
        ang = rng.uniform(math.pi * 1.05, math.pi * 1.95); r0 = rng.uniform(0.85, 1.0)
        x0 = cx + math.cos(ang) * W * 0.13 * r0; y0 = hy + math.sin(ang) * H * 0.095 * r0
        ln = rng.uniform(0.02, 0.07) * H; bend = rng.uniform(-0.6, 0.6)
        pts = []
        for s in np.linspace(0, 1, 12):
            a2 = ang + bend * s
            pts.append([x0 + math.cos(a2) * ln * s, y0 + math.sin(a2) * ln * s])
        p2 = np.array(pts) * 2                                          # drawn at 2x inside its own box, averaged down
        bx0, by0 = max(0, int(p2[:, 0].min()) // 2 - 3), max(0, int(p2[:, 1].min()) // 2 - 3)
        bx1, by1 = min(W, int(p2[:, 0].max()) // 2 + 4), min(H, int(p2[:, 1].max()) // 2 + 4)
        layer = np.zeros((2 * (by1 - by0), 2 * (bx1 - bx0)), np.uint8)
        cv2.polylines(layer, [p2.astype(np.int32) - np.array([2 * bx0, 2 * by0], np.int32)], False, 255, 1, cv2.LINE_AA)
        part = cv2.resize(layer.astype(np.float32) / 255, (bx1 - bx0, by1 - by0), interpolation=cv2.INTER_AREA) * rng.uniform(0.35, 0.9)
        hair[by0:by1, bx0:bx1] = np.maximum(hair[by0:by1, bx0:bx1], part)
    halo = cv2.GaussianBlur(torso, (0, 0), W * 0.006) * (yy < hy).astype(np.float32)
    hair = np.maximum(hair, np.clip(halo - torso, 0, 1) * 0.55 * (yy < hy + H * 0.02))
    alpha = np.clip(np.maximum.reduce([torso, arm_m, mug_m, hair]), 0, 1).astype(np.float32)
    # ---- true colours
    Fg = np.zeros((H, W, 3), np.float32)
    shirt = np.array([0.82, 0.78, 0.72], np.float32) if screen == 'green' else np.array([0.55, 0.22, 0.18], np.float32)
    Fg[:] = shirt
    head = (((xx - cx) / (W * 0.135)) ** 2 + ((yy - hy) / (H * 0.1)) ** 2 < 1) | ((yy < hy + H * 0.14) & (np.abs(xx - cx) < W * 0.06))
    Fg[head] = (0.86, 0.63, 0.52)
    Fg[arm_m > 0.01] = (0.84, 0.6, 0.5)
    tex = rng.normal(0, 0.02, (H // 4 + 1, W // 4 + 1)).astype(np.float32)
    Fg += cv2.resize(tex, (W, H), interpolation=cv2.INTER_CUBIC)[..., None]
    hair_only = hair > np.maximum(torso, arm_m)
    Fg[hair_only] = (0.24, 0.16, 0.11)
    Fg[(yy < hy - H * 0.05) & head] = (0.27, 0.18, 0.12)
    green = np.array([0.16, 0.62, 0.24], np.float32) if screen == 'green' else np.array([0.12, 0.28, 0.75], np.float32)
    patch = ((xx - cx) ** 2 / (W * 0.07) ** 2 + (yy - H * 0.62) ** 2 / (H * 0.035) ** 2) < 1     # a logo in the screen colour
    Fg[patch] = green; Fg[mug_m > 0.5] = green * 1.05
    Fg = np.clip(Fg, 0, 1)
    F_true = Fg.copy()
    # ---- spill: a cast of the screen colour, stronger near the edge and on the left (the brighter side of the screen)
    k = 1 if screen == 'green' else 2
    edge = np.clip(1 - cv2.GaussianBlur(alpha, (0, 0), W * 0.012) , 0, 1) * 2
    cast = np.clip(0.05 + 0.10 * edge + 0.05 * (1 - u), 0, 0.22)
    Fs = Fg.copy(); Fs[..., k] = np.clip(Fs[..., k] + cast * 0.35, 0, 1)
    I = alpha[..., None] * Fs + (1 - alpha[..., None]) * B
    I = np.clip(I + rng.normal(0, 0.008, I.shape).astype(np.float32), 0, 1).astype(np.float32)
    # ---- the person matte a segmenter gives: body + hand + held object (no hair strands), its edge a little soft and
    # off by a pixel or two
    seg = (np.maximum.reduce([torso, arm_m, mug_m]) > 0.5).astype(np.float32)
    seg = np.clip(cv2.GaussianBlur(cv2.dilate(seg, np.ones((3, 3), np.uint8)), (0, 0), W * 0.003), 0, 1).astype(np.float32)
    return I, alpha, F_true, seg


def through_codec(frames, fps=30, crf=18):
    """H.264 4:2:0 round trip (what a camera / phone file looks like)"""
    H, W = frames[0].shape[:2]
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / 'p.mp4'
        enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
                                '-c:v', 'libx264', '-preset', 'medium', '-crf', str(crf), '-pix_fmt', 'yuv420p', str(p)], stdin=subprocess.PIPE)
        for f in frames: enc.stdin.write((np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes())
        enc.stdin.close(); enc.wait()
        cap = cv2.VideoCapture(str(p)); out = []
        while True:
            ok, f = cap.read()
            if not ok: break
            out.append(cv2.cvtColor(f, cv2.COLOR_BGR2RGB).astype(np.float32) / 255)
        cap.release()
    return out


def grad_mag(a, sigma=1.4):
    gx = cv2.GaussianBlur(cv2.Sobel(a, cv2.CV_32F, 1, 0, ksize=3) / 8, (0, 0), sigma)
    gy = cv2.GaussianBlur(cv2.Sobel(a, cv2.CV_32F, 0, 1, ksize=3) / 8, (0, 0), sigma)
    return np.sqrt(gx * gx + gy * gy)


def metrics(a, gt):
    d = a - gt
    return dict(sad=float(np.abs(d).sum() / 1000), mse=float((d * d).mean() * 1000), grad=float(((grad_mag(a) - grad_mag(gt)) ** 2).sum() / 1000))


def ctx(img, seg, fps=30.0, t=0.0, frame=0):
    from studio.common import fx
    F = fx(); c = F.Ctx(); H, W = img.shape[:2]
    c.W, c.H, c.fps, c.t, c.lt, c.frame = W, H, fps, t, t, frame
    c.img = img.copy(); c.m = seg.copy(); c.fx, c.fy, c.fw = W / 2, H * 0.33, W * 0.26
    c.src = None; c.grade_at = None; c.shot = 0; c.reframe = None
    return c


def key_frame(img, seg, params=None, fps=30.0, t=0.0, frame=0):
    from studio import chroma as CK
    from studio.common import fx
    F = fx(); c = ctx(img, seg, fps, t, frame)
    e = F.Fx(dict({'fx': CK.NAME, 'start': 0.0, 'end': 10.0}, **(params or {})), fps)
    r = CK.key(c, e)
    return r, c, e


def bench(a):
    from studio import chroma as CK
    W = a.w; H = int(round(W * 16 / 9 / 2)) * 2
    frames = [plate(W, H, t=i / 30 * 3, screen=a.screen) for i in range(a.frames)]
    imgs = [f[0] for f in frames]
    if a.codec: imgs = through_codec(imgs)
    rows = []
    newbg = np.zeros((H, W, 3), np.float32); newbg[:] = (0.85, 0.35, 0.2)
    configs = {'default': {}, 'person off': {'person': 'off'}, 'no refine': {'refine': 0}, 'plate none': {'plate': 'none'},
               'person on': {'person': 'on'}}
    for name, params in configs.items():
        acc = []; ms = []
        for (I0, gt, Ft, seg), I in zip(frames, imgs):
            t0 = time.perf_counter()
            from studio.common import fx
            F = fx(); c = ctx(I, seg)
            e = F.Fx(dict({'fx': CK.NAME, 'start': 0.0, 'end': 10.0, 'mode': 'color', 'color': '#D95933', 'wrap': 0}, **params), 30.0)
            F.EFFECTS[CK.NAME][0](c, e)
            ms.append((time.perf_counter() - t0) * 1000)
            al = c.m
            ref = Ft * gt[..., None] + newbg * (1 - gt[..., None])
            mse = float(((c.img - ref) ** 2).mean())
            acc.append(dict(metrics(al, gt), psnr=10 * math.log10(1 / max(mse, 1e-10))))
        avg = {k: float(np.mean([x[k] for x in acc])) for k in acc[0]}
        rows.append(dict(config=name, **avg, ms=float(np.median(ms[1:] if len(ms) > 1 else ms))))
    out = dict(w=W, h=H, frames=a.frames, screen=a.screen, codec=bool(a.codec), rows=rows)
    for r in rows:
        print(f"{r['config']:12s} SAD {r['sad']:8.2f}  MSE {r['mse']:6.3f}  Grad {r['grad']:8.2f}  Comp {r['psnr']:5.2f} dB  {r['ms']:6.1f} ms/frame")
    if a.json: Path(a.json).write_text(json.dumps(out, indent=2), encoding='utf-8')
    return out


def video(a):
    W = a.w; H = int(round(W * 16 / 9 / 2)) * 2; fps = 30; n = int(a.seconds * fps)
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
                            '-f', 'lavfi', '-i', f'sine=frequency=220:sample_rate=48000:duration={a.seconds}',
                            '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.0',
                            '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                            '-c:a', 'aac', '-shortest', '-movflags', '+faststart', a.out], stdin=subprocess.PIPE)
    for i in range(n):
        enc.stdin.write((plate(W, H, t=i / fps, screen=a.screen)[0] * 255 + 0.5).astype(np.uint8).tobytes())
    enc.stdin.close(); enc.wait()
    print(a.out)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['bench', 'video']); ap.add_argument('out', nargs='?')
    ap.add_argument('--w', type=int, default=1080); ap.add_argument('--frames', type=int, default=6)
    ap.add_argument('--screen', default='green'); ap.add_argument('--codec', action='store_true'); ap.add_argument('--json')
    ap.add_argument('--seconds', type=float, default=4.0)
    a = ap.parse_args()
    bench(a) if a.cmd == 'bench' else video(a)


if __name__ == '__main__':
    main()
