"""Colour: match every shot to the others, then give the whole reel one look.

Per shot (shots come from the tracker's hard-cut detection) it samples frames and measures mid-tone colour cast,
median brightness and black/white points, then builds three 1-D LUTs (R, G, B) that
  1. neutralise most of the colour cast (strength `wb`), so a purple-lit shot and a warm one sit together,
  2. move the median brightness toward a common target and stretch levels a little,
  3. apply the look: soft S-curve contrast, teal-ish shadows, warm highlights.
Saturation is a separate cheap step. Applied to the camera frames only - graphics keep their true colours.

Looks: creator (default: clean, warm, punchy), cinematic (darker, more split-toning), natural (match only), none.
"""
import hashlib, json, os
from pathlib import Path

import cv2
import numpy as np

_CODE = hashlib.sha1(Path(__file__).read_bytes()).hexdigest()[:8]   # cached LUTs follow this file's code

LOOKS = {
    #            contrast  sat   shadow tint (r,g,b)       highlight tint          target luma  wb strength
    'creator':   (0.10,   1.12, (-0.010, 0.004, 0.016),   (0.022, 0.008, -0.020), 0.48,        0.6),
    'cinematic': (0.16,   1.02, (-0.022, 0.010, 0.034),   (0.032, 0.012, -0.030), 0.44,        0.6),
    'natural':   (0.04,   1.04, (0, 0, 0),                (0, 0, 0),              0.48,        0.5),
}


def shot_stats(frames):
    """frames: list of RGB uint8 (small is fine). Returns mid-tone mean RGB, median luma, 1st/99th luma percentiles."""
    px = np.concatenate([f.reshape(-1, 3) for f in frames]).astype(np.float32) / 255
    lum = px @ np.float32([0.299, 0.587, 0.114])
    mid = (lum > 0.15) & (lum < 0.85)
    mean = px[mid].mean(0) if mid.sum() > 100 else px.mean(0)
    return {'mean': mean.tolist(), 'median': float(np.median(lum)), 'lo': float(np.percentile(lum, 1)), 'hi': float(np.percentile(lum, 99))}


def build_luts(stats, look='creator', strength=1.0):
    """(3, 256) uint8 LUT for one shot. `strength` < 1 for shots that should be touched less (screen recordings)."""
    con, _, sh, hi_t, target, wb = LOOKS[look]
    x = np.linspace(0, 1, 256, dtype=np.float32)
    mean = np.float32(stats['mean']); gray = mean.mean()
    gains = 1 + (gray / np.maximum(mean, 1e-3) - 1) * wb * strength            # partial grey-world white balance
    lo, hi = stats['lo'], stats['hi']
    lo_t, hi_t2 = lo * (1 - 0.5 * strength), hi + (1 - hi) * 0.5 * strength    # gentle level stretch
    med = np.clip((stats['median'] - lo) / max(hi - lo, 1e-3), 0.05, 0.95)
    gamma = np.clip(np.log(target) / np.log(med), 0.7, 1.4) ** strength          # median -> target brightness
    out = np.zeros((3, 256), np.uint8)
    for ch in range(3):
        v = np.clip(x * gains[ch], 0, 1)
        v = np.clip((v - lo_t) / max(hi_t2 - lo_t, 1e-3), 0, 1) ** gamma
        v = v + con * strength * (v - 0.5) * (1 - np.abs(2 * v - 1))           # soft S-curve, ends untouched
        v = v + (1 - v) ** 2 * sh[ch] * strength + v ** 2 * hi_t[ch] * strength   # split toning
        out[ch] = np.clip(v * 255 + 0.5, 0, 255).astype(np.uint8)
    return out


def apply(rgb, lut, sat):
    """In place-ish: per-channel LUT then saturation around luma. rgb uint8 HxWx3."""
    r, g, b = cv2.split(rgb)
    out = cv2.merge([cv2.LUT(r, lut[0]), cv2.LUT(g, lut[1]), cv2.LUT(b, lut[2])])
    if abs(sat - 1) > 0.01:
        gray = cv2.cvtColor(cv2.cvtColor(out, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB)
        out = cv2.addWeighted(out, sat, gray, 1 - sat, 0)
    return out


def plan_grade(video, trk, look='creator', samples=8):
    """{'look', 'sat', 'luts': (shots, 3, 256)} for a video, using the tracker's shot index. Cached in
    <video>.studio/grade/ by the video, the look, the shots and which of them have a person (the sampled frames take
    ~2 s to read on every render and export otherwise)."""
    if look in (None, 'none'): return None
    from .common import Frames, signature, workdir
    shot = np.asarray(trk['shot']); has_face = np.asarray(trk['has_face'])
    tracked = np.asarray(trk.get('tracked', np.ones(len(shot), bool)))
    shots = [np.where(shot == s)[0] for s in range(int(shot.max()) + 1)]
    person = [bool(has_face[idx][tracked[idx]].mean() > 0.2) if tracked[idx].any() else True for idx in shots]   # untracked: assume a person
    key = hashlib.sha1(json.dumps([_CODE, signature(video), look, samples, len(shot), [int(i[0]) for i in shots], person]).encode()).hexdigest()[:16]
    folder = workdir(video) / 'grade'; f = folder / f'{key}.npy'
    if f.exists():
        try:
            luts = np.load(f); os.utime(f); return {'look': look, 'sat': LOOKS[look][1], 'luts': luts}
        except (OSError, ValueError): pass
    fr = Frames(video, None); luts = []
    for idx, p in zip(shots, person):
        picks = idx[np.linspace(0, len(idx) - 1, min(samples, len(idx))).astype(int)]
        frames = [cv2.resize(x, (135, 240), interpolation=cv2.INTER_AREA) for x in (fr.get(int(i)) for i in picks) if x is not None]
        luts.append(build_luts(shot_stats(frames), look, 1.0 if p else 0.45))   # screens/B-roll: lighter touch
    fr.close(); luts = np.stack(luts)
    folder.mkdir(exist_ok=True); part = folder / f'{key}.{os.getpid()}.part.npy'
    np.save(part, luts); os.replace(part, f)
    done = [p for p in folder.glob('*.npy') if '.part' not in p.name]
    for old in sorted(done, key=lambda p: p.stat().st_mtime)[:-8]: old.unlink(missing_ok=True)   # the latest few
    return {'look': look, 'sat': LOOKS[look][1], 'luts': luts}


def to_cube(lut, sat, path, size=33):
    """Write the shot's exact grade (1-D LUTs + saturation) as a 3-D .cube for ffmpeg's lut3d, so frames that skip
    Python (no effect on them) get the same colour as the ones that go through it."""
    g = np.linspace(0, 255, size, dtype=np.float32)
    b, gg, r = np.meshgrid(g, g, g, indexing='ij')                  # .cube order: red fastest
    rgb = np.stack([r, gg, b], -1).reshape(-1, 3)
    out = np.stack([np.interp(rgb[:, k], np.arange(256), lut[k].astype(np.float32)) for k in range(3)], 1)
    lum = out @ np.float32([0.299, 0.587, 0.114])
    out = np.clip(lum[:, None] + (out - lum[:, None]) * sat, 0, 255) / 255
    with open(path, 'w') as f:
        f.write(f'LUT_3D_SIZE {size}\n'); f.write('\n'.join(f'{x:.5f} {y:.5f} {z:.5f}' for x, y, z in out)); f.write('\n')
    return path
