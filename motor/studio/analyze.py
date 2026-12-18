"""Understand a raw video in one command: transcript with word times, silences, shots, motion, contact sheets
and a speech-aware cut proposal that keeps silent moments where something is happening on screen.
Built for long talking videos (minutes to half an hour) as well as short clips.

usage: python -m studio.analyze <video> [--model small] [--lang en] [--device auto|cpu|cuda|ov-gpu|...] [--force]
                                [--transcript now|later|only]
  --device:     auto = the transcription plan this machine measured (studio.hw): iGPU / GPU / NPU / CPU
  --transcript: now (default) everything in one go; later = everything but the words (analysis.json says
                transcript_state "none" and proposes cuts from the silences); only = the words for a `later`
                analysis, analysis.json rewritten as pieces of the transcript arrive ("words" events)
  --probe-only: the import, in about a second: probe, write a placeholder analysis.json (scan_state "pending")
  A source the browser cannot play gets its playable copy (source_web.mp4) first, with the encoder studio.hw measured.
Everything is cached in <video folder>/<stem>.studio/, keyed by the video's signature, so a second run is instant.

Review material in <stem>.studio/sheets/:
  sheet_N.png     timestamped tiles (2 fps for short videos; a coarser rate for long ones, at most ~12 sheets)
  shots_N.png     long videos: one row per shot - start / middle / end frame, time range, first words said
"""
import argparse, json, math, re, shutil, subprocess, sys, threading, time, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from .common import FONTS, MediaError, emit, load_json, probe, run, save_json, signature, source_filters, tonemap_chain, workdir

SILENCE_DB, SILENCE_MIN = -35, 0.3
MOTION_BIN = 0.25          # seconds per motion sample
PAD_IN, PAD_OUT = 0.12, 0.25
OUTRO_HOLD = 1.0           # the very last shot keeps a beat after the last word (reaction / smile)
KEEP_PAUSE = 0.7           # pauses inside a shot shorter than this always stay (natural rhythm)
JUMP_PAUSE = 0.8           # mid-shot pauses at least this long (and visually still) are proposed as jump cuts
MIN_CUT = 0.15             # don't bother removing slivers shorter than this
MIN_KEEP = 0.4
CUT_ABS, CUT_REL = 26.0, 3.5   # hard cut: frame diff (0-255, 90px gray) above CUT_ABS and CUT_REL x local median
MIN_SHOT = 0.3
LONG = 90.0                # seconds: above this the video gets shot sheets, coarse sheets and a compact summary
MAX_SHEETS, TILES = 12, 40 # coarse sheets: at most MAX_SHEETS sheets of TILES tiles
SHOTS_PER_SHEET = 8
PARTIAL_EVERY = 3.0        # seconds: least time between two rewrites of analysis.json while the words arrive


# ---------- cache ----------
class Cache:
    def __init__(self, wd, force):
        self.p = wd / 'cache.json'; self.d = {} if force else load_json(self.p, {})

    def ok(self, stage, key, *files):
        """key matches, or extends it (older versions added the beam size and decoder to the transcript key)"""
        v = self.d.get(stage) or ''
        return (v == key or v.startswith(key + ':')) and all(Path(f).exists() for f in files)

    def mark(self, stage, key):
        self.d[stage] = key; save_json(self.p, self.d)


def timed(name, fn, times):
    t = time.perf_counter(); r = fn(); times[name] = time.perf_counter() - t; return r


def hms(t):
    t = max(0.0, float(t)); return f'{int(t // 3600)}:{int(t // 60) % 60:02d}:{t % 60:05.2f}' if t >= 3600 else f'{int(t // 60)}:{t % 60:05.2f}'


# ---------- audio / transcript ----------
def extract_audio(video, wav):
    run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav])


def read_wav(wav):
    with wave.open(str(wav), 'rb') as w:
        return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768


def transcribe(wav, model_name, lang, device='auto', log=print, on_piece=None):
    """Word-timed transcript on the transcription plan this machine measured (studio.hw / studio.transcribe:
    an Intel iGPU, an NVIDIA GPU, Apple silicon or the CPU - greedy decoding of VAD windows, silences skipped).
    on_piece(segments, words, done_s, total_s) is called in time order as pieces finish."""
    from . import hw, transcribe as T
    audio = read_wav(wav)          # a numpy array, not a path: faster-whisper's own decoder breaks with the installed PyAV
    plan = hw.transcriber(audio, model_name, log=log) if device == 'auto' else [{'backend': device}]
    done = []
    def piece(segs, t, total):
        done.extend(segs)
        if on_piece: on_piece([{k: s[k] for k in ('s', 'e', 'text')} for s in done], sorted((w for s in done for w in s['words']), key=lambda w: w['s']), t, total)
    return T.transcribe(audio, lang, model_name, plan, log=log, on_piece=piece)


def detect_silences(wav, dur):
    err = run(['ffmpeg', '-v', 'info', '-i', wav, '-af', f'silencedetect=noise={SILENCE_DB}dB:d={SILENCE_MIN}', '-f', 'null', '-']).stderr
    starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', err)]
    ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', err)]
    if len(ends) < len(starts): ends.append(dur)
    return [{'s': round(s, 3), 'e': round(e, 3)} for s, e in zip(starts, ends)]


# ---------- video: ONE decode pass for motion, cuts and review frames ----------
PROXY = 'source_web.mp4'     # browser-playable copy of a source the browser cannot play (HEVC, ProRes, MKV, AVI, HDR...)
PROXY_SHORT = 540           # short side: sharp enough for the player while a cut is rebuilt, light to decode


def video_pass(video, info, frames_dir, proxy=None, on_progress=None):
    """Decodes the video once: 90-px grey frames at full rate (motion + hard cuts) are piped back, and
    2 fps 240-px JPEGs (review sheets) are written to frames_dir. With `proxy`, the same decode also writes a small
    browser-playable H.264 + AAC copy with the source's own timestamps (the editor's filmstrip, and the player while a
    cut is being rebuilt). Returns per-frame diffs."""
    portrait = info['w'] <= info['h']
    gw, gh = (90, 160) if portrait else (160, 90)
    frames_dir.mkdir(parents=True, exist_ok=True)
    for f in frames_dir.glob('f_*.jpg'): f.unlink()
    pre = source_filters(info, tonemap=False)                # deinterlace, square pixels, even size (rotation: by ffmpeg)
    tm = (',' + tonemap_chain(info)) if info.get('hdr') else ''   # HDR -> SDR on the small copies only (cheap)
    n_out = 3 if proxy else 2
    fc = (f"[0:v]{pre},split={n_out}[a][b]{'[c]' if proxy else ''};[a]scale={gw}:{gh},format=gray[g];"
          f"[b]fps=2,scale={'240:-2' if portrait else '-2:240'}{tm}[s]")
    cmd = ['ffmpeg', '-v', 'error', '-i', str(video), '-an', '-filter_complex', fc, '-map', '[g]', '-fps_mode', 'passthrough', '-f', 'rawvideo',
           'pipe:1', '-map', '[s]', '-q:v', '5', str(frames_dir / 'f_%06d.jpg')]
    tmp = None
    if proxy:
        s = f"'trunc(min({PROXY_SHORT},i{'w' if portrait else 'h'})/2)*2'"         # never upscaled
        size = f'w={s}:h=-2' if portrait else f'w=-2:h={s}'
        cmd[cmd.index('-filter_complex') + 1] = fc + f";[c]scale={size}{tm},format=yuv420p[p]"
        tmp = Path(proxy).with_name('.' + Path(proxy).name + '.tmp.mp4')
        cmd += ['-map', '[p]', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode', '-crf', '28',
                '-g', str(max(1, int(round(info['fps'] / 2)))), '-fps_mode', 'passthrough', '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
                '-movflags', '+faststart', '-y', str(tmp)]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)
    errs = []
    threading.Thread(target=lambda: errs.append(p.stderr.read()), daemon=True).start()
    n = gw * gh; buf = bytearray(n); mv = memoryview(buf); prev = None; diffs = []
    expect = max(1, int(info['dur'] * (info.get('fps') or 30))); step = max(1, expect // 50)
    while True:
        got = 0
        while got < n:
            r = p.stdout.readinto(mv[got:])
            if not r: break
            got += r
        if got < n: break
        cur = np.frombuffer(buf, np.uint8).astype(np.int16)
        diffs.append(0.0 if prev is None else float(np.abs(cur - prev).mean())); prev = cur
        if on_progress and len(diffs) % step == 0: on_progress(min(1.0, len(diffs) / expect))
    code = p.wait()
    if code != 0 and not diffs:
        err = (errs[0] if errs else b'').decode(errors='replace').strip().splitlines()[-1:] or ['']
        raise MediaError(f'The video track of {Path(video).name} could not be decoded ({err[0][:160]}).')
    if tmp:
        if code == 0 and tmp.exists() and tmp.stat().st_size > 0: tmp.replace(proxy)
        else: tmp.unlink(missing_ok=True)
    return diffs


def fast_proxy(video, info, out, on_progress=None, log=print):
    """The browser-playable copy first, on its own (the editor plays it while the rest of the video is read): low
    resolution, the H.264 encoder studio.hw measured on this machine (QuickSync / NVENC / AMF / VideoToolbox, or
    libx264 ultrafast), AAC audio, faststart. Falls back to libx264 when the hardware encoder refuses."""
    from . import hw
    try: enc = hw.profile(log=lambda *a: None).get('encoder') or 'libx264'
    except Exception: enc = 'libx264'
    portrait = info['w'] <= info['h']
    s = f"'trunc(min({PROXY_SHORT},i{'w' if portrait else 'h'})/2)*2'"
    size = f'w={s}:h=-2' if portrait else f'w=-2:h={s}'
    tm = (',' + tonemap_chain(info)) if info.get('hdr') else ''
    tmp = Path(out).with_name('.' + Path(out).name + '.tmp.mp4'); total = max(info['dur'], 1e-3)
    def go(e):
        venc = ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode', '-crf', '28'] if e == 'libx264' else hw.ENC_ARGS[e]
        cmd = ['ffmpeg', '-v', 'error', '-y', '-i', str(video), '-map', '0:v:0', '-map', '0:a:0?',
               '-vf', f"{source_filters(info, tonemap=False)},scale={size}{tm},format={'yuv420p' if e == 'libx264' else 'nv12'}",
               *venc, '-g', str(max(1, int(round(info['fps'] / 2)))), '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
               '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', str(tmp)]
        pr = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        err = []; threading.Thread(target=lambda: err.append(pr.stderr.read()), daemon=True).start()
        for line in pr.stdout:
            if line.startswith('out_time_us=') and on_progress:
                try: on_progress(min(1.0, int(line.split('=')[1]) / 1e6 / total))
                except ValueError: pass
        if pr.wait() or not tmp.exists() or tmp.stat().st_size == 0: raise RuntimeError((err[0] if err else '').strip()[-300:])
    try: go(enc)
    except Exception as ex:
        if enc == 'libx264': raise MediaError(f'No browser-playable copy of {Path(video).name} could be made ({str(ex)[:160]}).')
        log(f'  proxy: {enc} failed ({str(ex)[:80]}) - libx264'); go('libx264')
    tmp.replace(out)


def find_cuts(diffs, fps, dur):
    """Hard cuts from the grey frame diffs: a spike well above the local level (camera moves don't qualify)."""
    d = np.asarray(diffs, np.float32); cuts = []
    if len(d) < 3: return cuts
    w = max(3, int(fps * 0.5))
    for i in range(1, len(d)):
        if d[i] < CUT_ABS: continue
        nb = np.concatenate([d[max(1, i - w):i], d[i + 1:i + 1 + w]])
        if d[i] >= CUT_REL * max(1.0, float(np.median(nb)) if len(nb) else 1.0):
            t = round(i / fps, 3)
            if 0.2 < t < dur - 0.2 and (not cuts or t - cuts[-1] >= MIN_SHOT): cuts.append(t)
    return cuts


def shots_from(cuts, dur):
    b = [0.0] + cuts + [round(dur, 3)]
    return [{'s': b[i], 'e': b[i + 1]} for i in range(len(b) - 1)]


# ---------- review sheets ----------
def _font(size):
    from PIL import ImageFont
    try:
        f = ImageFont.truetype(str(FONTS / 'Inter.ttf'), int(size))
        try: f.set_variation_by_axes([24, 640])
        except Exception: pass
        return f
    except Exception:
        return ImageFont.load_default()


def _frame_at(frames_dir, t, count):
    """The 2 fps JPEG nearest to time t (fps filter frame k shows t = k / 2)."""
    from PIL import Image
    k = min(count, max(1, int(round(t * 2)) + 1))
    p = frames_dir / f'f_{k:06d}.jpg'
    return Image.open(p).convert('RGB') if p.exists() else None


def build_sheets(frames_dir, out_dir, dur, shots):
    """Timestamped tile sheets (2 fps when short, coarser when long) and, for long videos, one row per shot."""
    from PIL import Image, ImageDraw
    out_dir.mkdir(exist_ok=True)
    for f in list(out_dir.glob('sheet_*.png')) + list(out_dir.glob('shots_*.png')): f.unlink()
    count = len(list(frames_dir.glob('f_*.jpg'))); memo = {}
    def frame(t, side=0):
        """side -1/+1: round toward the earlier/later sample so a shot's end/start frame never leaks across a cut"""
        x = t * 2; k = min(count, max(1, (math.floor(x) if side < 0 else math.ceil(x) if side > 0 else int(round(x))) + 1))
        if k not in memo: memo[k] = _frame_at(frames_dir, t, count)
        return memo[k]
    if not count: return {'sheets': [], 'shot_sheets': [], 'sheet_step': None}
    sample = frame(0); tw = 180; th = int(tw * sample.height / sample.width)
    # coarse step: 0.5 s for short videos, otherwise the nicest step that keeps <= MAX_SHEETS sheets
    step = 0.5
    if dur > LONG:
        need = dur / (MAX_SHEETS * TILES)
        step = next((s for s in (1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300) if s >= need), math.ceil(need))
    times = list(np.arange(0, dur, step)); f_ts = _font(15); sheets = []
    for si in range(0, len(times), TILES):
        chunk = times[si:si + TILES]; cols = 10; rows = math.ceil(len(chunk) / cols)
        sh = Image.new('RGB', (cols * tw, rows * th), (0, 0, 0)); d = ImageDraw.Draw(sh)
        for j, t in enumerate(chunk):
            im = frame(t)
            if im is None: continue
            x, y = (j % cols) * tw, (j // cols) * th; sh.paste(im.resize((tw, th)), (x, y))
            lab = hms(t); bw = d.textlength(lab, font=f_ts) + 8
            d.rectangle([x + 3, y + 3, x + 3 + bw, y + 23], fill=(0, 0, 0)); d.text((x + 7, y + 5), lab, font=f_ts, fill=(255, 220, 0))
        p = out_dir / f'sheet_{len(sheets) + 1}.png'; sh.save(p); sheets.append(str(p))
    shot_sheets = []
    if dur > LONG and shots:
        fw = 150; fh = int(fw * sample.height / sample.width); txt_w = 560; rh = fh + 10
        f_big, f_small = _font(22), _font(17)
        for si in range(0, len(shots), SHOTS_PER_SHEET):
            grp = shots[si:si + SHOTS_PER_SHEET]
            sh = Image.new('RGB', (3 * fw + 20 + txt_w, len(grp) * rh), (16, 16, 18)); d = ImageDraw.Draw(sh)
            for r, s in enumerate(grp):
                y = r * rh + 5; a, b = s['s'], s['e']; pad = min(0.6, (b - a) / 4)
                for c, (t, side) in enumerate(((a + pad, 1), ((a + b) / 2, 0), (b - pad, -1))):
                    im = frame(t, side)
                    if im is not None: sh.paste(im.resize((fw, fh)), (c * fw + (c * 4), y))
                x = 3 * fw + 20
                d.text((x, y + 4), f"#{si + r + 1}  {hms(a)} - {hms(b)}  ({b - a:.1f}s)", font=f_big, fill=(255, 220, 0))
                words = (s.get('text') or '(no speech)').split(); line, lines = '', []
                for w in words[:40]:
                    if d.textlength(line + ' ' + w, font=f_small) > txt_w - 20: lines.append(line); line = w
                    else: line = (line + ' ' + w).strip()
                    if len(lines) == 4: break
                if line and len(lines) < 4: lines.append(line)
                for k, ln in enumerate(lines): d.text((x, y + 38 + k * 24), ln, font=f_small, fill=(230, 230, 230))
            p = out_dir / f'shots_{len(shot_sheets) + 1}.png'; sh.save(p); shot_sheets.append(str(p))
    return {'sheets': sheets, 'shot_sheets': shot_sheets, 'sheet_step': step}


# ---------- reasoning ----------
def bin_motion(diffs, fps, cuts, dur):
    """Per-MOTION_BIN energy, ignoring the spike a hard cut causes."""
    d = np.array(diffs, np.float32)
    for c in cuts:
        i = int(round(c * fps)); d[max(0, i - 1):i + 2] = 0
    nb = int(np.ceil(dur / MOTION_BIN)); out = []
    for b in range(nb):
        a, z = int(b * MOTION_BIN * fps), int((b + 1) * MOTION_BIN * fps)
        seg = d[a:z]; out.append(round(float(seg.mean()) if len(seg) else 0.0, 3))
    return out


def motion_in(motion, s, e):
    a, z = int(s / MOTION_BIN), max(int(s / MOTION_BIN) + 1, int(np.ceil(e / MOTION_BIN)))
    seg = motion[a:z]; return float(np.mean(seg)) if seg else 0.0


def refine_words(words, silences, cuts):
    """Whisper glues words across pauses and cuts; pull word edges out of detected silence and off hard cuts."""
    out = []; si = 0; ci = 0
    for i, w in enumerate(words):
        s, e = w['s'], w['e']
        while si < len(silences) and silences[si]['e'] < s - 5: si += 1     # silences/cuts are sorted: scan a window
        for sl in silences[si:]:
            if sl['s'] > e: break
            if sl['s'] <= s < sl['e'] < e: s = sl['e']                      # starts inside a silence
            if s < sl['s'] < e <= sl['e']: e = sl['s']                      # ends inside a silence
            glued = i > 0 and abs(words[i - 1]['e'] - w['s']) < 0.02
            if glued and s < sl['s'] and sl['e'] < e and sl['e'] - sl['s'] >= 0.3: s = sl['e']  # pause hidden inside
        while ci < len(cuts) and cuts[ci] < s - 5: ci += 1
        for c in cuts[ci:]:                                                 # nobody says a word across a hard cut
            if c > e: break
            if s < c < e: s, e = (c, e) if e - c >= c - s else (s, c)
        out.append({**w, 's': round(s, 3), 'e': round(max(e, s + 0.05), 3)})
    return out


def suggest(shots, words, motion, dur, fps, visual_thr, silences=None):
    keep, dead, keep_flags = [], [], []
    snap = lambda t: round(round(t * fps) / fps, 3)

    def silent(s, e):
        """How much of [s, e) the sound is actually silent (the detected silences); None = not measured."""
        if silences is None: return None
        return sum(max(0.0, min(e, x['e']) - max(s, x['s'])) for x in silences)

    def gap(s, e, where):
        """Decide one stretch without words: True = keep it."""
        if e - s < MIN_CUT: return True
        q = silent(s, e)
        if q is not None and q < 0.6 * (e - s):
            # no words but the sound is there (the transcript skipped a stretch, music, a laugh): never a pause
            keep_flags.append({'s': round(s, 2), 'e': round(e, 2), 'reason': 'sound', 'where': where, 'silent': round(q, 2)}); return True
        m = motion_in(motion, s, e)
        if m >= visual_thr:
            keep_flags.append({'s': round(s, 2), 'e': round(e, 2), 'reason': 'visual', 'where': where, 'motion': round(m, 2)}); return True
        kind = 'jump cut' if where == 'pause' else 'dead air'
        dead.append({'s': round(s, 2), 'e': round(e, 2), 'reason': f'{kind} ({where})', 'kind': kind, 'motion': round(m, 2)}); return False

    wi = 0
    for k, sh in enumerate(shots):
        while wi < len(words) and (words[wi]['s'] + words[wi]['e']) / 2 < sh['s']: wi += 1
        ws = []
        while wi < len(words) and (words[wi]['s'] + words[wi]['e']) / 2 < sh['e']: ws.append(words[wi]); wi += 1
        if not ws:  # a shot with no speech is B-roll: keep it, it is there to show something
            keep.append({'s': sh['s'], 'e': sh['e'], 'reason': 'b-roll (no speech)'}); continue
        last = k == len(shots) - 1
        a = max(sh['s'], ws[0]['s'] - PAD_IN)
        if gap(sh['s'], a, 'head'): a = sh['s']
        pieces, cur = [], a
        for w0, w1 in zip(ws, ws[1:]):
            g0, g1 = w0['e'] + PAD_OUT, w1['s'] - PAD_IN
            if w1['s'] - w0['e'] < JUMP_PAUSE or g1 <= g0: continue                  # < 0.8 s: natural rhythm, keep
            if not gap(g0, g1, 'pause'): pieces.append((cur, g0)); cur = g1
        z = min(sh['e'], ws[-1]['e'] + (OUTRO_HOLD if last else PAD_OUT))
        if gap(z, sh['e'], 'tail'): z = sh['e']
        pieces.append((cur, z))
        keep += [{'s': snap(p0), 'e': snap(p1), 'reason': 'speech'} for p0, p1 in pieces if p1 - p0 >= MIN_KEEP]
    keep.sort(key=lambda k: k['s'])
    for a, b in zip(keep, keep[1:]):                # snapping to frames can make neighbours overlap by a millisecond
        if b['s'] < a['e']: b['s'] = a['e']
    keep = [k for k in keep if k['e'] - k['s'] > 1e-3]
    return keep, dead, keep_flags


def speech_proxy(silences, a, b):
    """The sound between detected silences in [a, b): stands in for words the transcript has not delivered yet, so a
    cut proposal exists before the voice is decoded (pauses and dead air are silences either way; noise that is not
    speech only makes it keep more)."""
    out, t = [], a
    for sl in silences:
        if sl['e'] <= t: continue
        if sl['s'] >= b: break
        if sl['s'] > t: out.append({'w': '', 's': round(t, 3), 'e': round(sl['s'], 3)})
        t = sl['e']
    if t < b: out.append({'w': '', 's': round(t, 3), 'e': round(b, 3)})
    return [w for w in out if w['e'] - w['s'] >= 0.05]


def save_atomic(path, obj):
    """analysis.json is read by the server while the words arrive: never let it see half a file"""
    tmp = Path(path).with_name(Path(path).name + '.tmp'); save_json(tmp, obj); tmp.replace(path)


# ---------- main ----------
def placeholder(video, sig, info, model):
    """analysis.json of a video that was only probed (the import): the whole video as one shot, nothing read yet"""
    dur = info['dur']
    return {'video': str(video), 'signature': sig, 'probe': info, 'language': None, 'language_prob': 0, 'model': model,
            'transcriber': {}, 'transcript_state': 'none', 'transcript_done': 0, 'scan_state': 'pending',
            'duration': round(dur, 3), 'long': dur > LONG, 'shots': [{'s': 0.0, 'e': round(dur, 3), 'text': '', 'motion': 0}], 'cuts': [],
            'silences': [], 'words': [], 'transcript': [], 'motion': {'bin': MOTION_BIN, 'values': [], 'rest': 0, 'visual_threshold': 0},
            'suggested_keep': [{'s': 0.0, 'e': round(dur, 3), 'reason': 'not read yet'}], 'dead_air': [], 'kept_visual_silences': [],
            'removed': {'total': 0}, 'duration_after': round(dur, 3), 'sheets': [], 'shot_sheets': [], 'sheet_step': None, 'web_proxy': None,
            'files': {}}


def analyze(video, model='small', lang=None, force=False, device='auto', transcript='now', log=print, probe_only=False):
    """transcript: 'now' everything in one go; 'later' everything but the words (the words only when asked for:
    analysis.json says transcript_state "none"); 'only' the words of a 'later' analysis, rewritten as they arrive.
    probe_only: the import - probe the file, write a placeholder analysis.json (an existing one stays) and return."""
    video = Path(video).resolve(); wd = workdir(video); cache = Cache(wd, force); sig = signature(video)
    times = {}; t0 = time.perf_counter()
    info = probe(video); dur = info['dur']
    if probe_only:
        old = load_json(wd / 'analysis.json', None) if not force else None
        if not (old and old.get('signature') == sig): old = placeholder(video, sig, info, model); save_atomic(wd / 'analysis.json', old)
        times['total'] = time.perf_counter() - t0
        return old, times
    wav = wd / 'audio16k.wav'; frames_dir = wd / '_frames2fps'
    if info['has_audio'] and not cache.ok('audio', sig, wav):
        timed('audio', lambda: extract_audio(video, wav), times); cache.mark('audio', sig)
    if dur > LONG and transcript != 'only': log(f'{video.name}: {hms(dur)} long - analysing...')
    def progress(pct, msg):                       # 'only': the seconds of audio decoded are the whole progress
        if transcript != 'only': emit('progress', stage='analyze', done=round(pct, 1), total=100, msg=msg)

    tkey = f'{sig}:{model}:{lang}'
    have_words = not info['has_audio'] or cache.ok('transcript', tkey, wd / 'transcript.json', wd / 'words.json')
    later = transcript == 'later' and not have_words
    progress(5, 'reading the video' if later else 'transcribing the voice')
    ctx = {}; base = threading.Event(); last = [0.0]

    def on_piece(segments, words, done, total):
        """real progress: seconds of audio decoded; in 'only' mode the analysis is rewritten with the words so far"""
        if transcript == 'only':
            emit('progress', stage='transcribe', done=round(done, 1), total=round(total, 1), msg=f'transcribing {hms(done)} / {hms(total)}')
        else: progress(5 + 85 * done / max(total, 1e-3), f'transcribing {hms(done)} / {hms(total)}')
        if transcript != 'only' or not base.is_set() or done >= total or time.perf_counter() - last[0] < PARTIAL_EVERY: return
        last[0] = time.perf_counter()
        save_atomic(wd / 'analysis.json', build({'language': None, 'prob': 0, 'model': model, 'segments': segments}, words, 'running', done))
        emit('words', analysis=str(wd / 'analysis.json'), done=round(done, 1), total=round(total, 1), words=len(words))

    def t_transcript():
        if not info['has_audio']: return {'language': None, 'prob': 0, 'model': model, 'segments': []}, []
        if have_words: return load_json(wd / 'transcript.json'), load_json(wd / 'words.json')
        if later: return None, None
        tr, ws = transcribe(wav, model, lang, device, log, on_piece); save_json(wd / 'transcript.json', tr); save_json(wd / 'words.json', ws)
        cache.mark('transcript', tkey); return tr, ws

    proxy = None if info.get('web') or info.get('audio_only') else wd / PROXY
    if proxy is None: (wd / PROXY).unlink(missing_ok=True)
    elif transcript != 'only' and not (cache.ok('proxy', sig, proxy) or cache.ok('video', sig, proxy)):
        # a source the browser cannot play: its playable copy before anything else, so the editor shows the video
        t = time.perf_counter()
        fast_proxy(video, info, proxy, lambda f: emit('progress', stage='proxy', done=round(100 * f, 1), total=100,
                                                      msg=f'making a browser-playable copy {hms(f * dur)} / {hms(dur)}'), log)
        cache.mark('proxy', sig); times['proxy'] = time.perf_counter() - t
        emit('proxy', path=str(proxy))
    frames_kept = lambda: frames_dir.exists() and any(frames_dir.glob('f_*.jpg'))

    def t_video():
        """motion diffs + cuts (one decode); keeps the 2 fps frames only until the sheets are built"""
        if info.get('audio_only'):                       # a voice-over: one "shot", no picture to look at
            return {'fps': 30.0, 'diffs': [0.0] * max(1, int(dur * 30))}, {'cuts': [], 'shots': shots_from([], dur)}
        have = [wd / 'motion_raw.json', wd / 'scenes.json'] + ([proxy] if proxy else [])
        if cache.ok('video', sig, *have) and (cache.ok('sheets', f'{sig}:{tkey}', wd / 'sheets.json') or frames_kept()):
            return load_json(wd / 'motion_raw.json'), load_json(wd / 'scenes.json')
        diffs = video_pass(video, info, frames_dir, None if proxy and proxy.exists() else proxy,
                           lambda f: progress(5 + 80 * f, f'reading the video {hms(f * dur)} / {hms(dur)}') if later else None)
        if not diffs: raise MediaError(f'The video track of {video.name} has no frames that could be decoded.')
        fps_eff = len(diffs) / dur if dur else info['fps']
        cuts = find_cuts(diffs, fps_eff, dur)
        raw = {'fps': fps_eff, 'diffs': [round(x, 2) for x in diffs]}; sc = {'cuts': cuts, 'shots': shots_from(cuts, dur)}
        save_json(wd / 'motion_raw.json', raw); save_json(wd / 'scenes.json', sc); cache.mark('video', sig)
        return raw, sc

    def cached_stage(name, fn, path):
        if cache.ok(name, sig, path): return load_json(path)
        r = fn(); save_json(path, r); cache.mark(name, sig); return r

    def build(tr, words_raw, state, done=None):
        """analysis.json from the pieces; where there are no words (yet) the cut proposal runs on the sound between silences"""
        silences, scenes, motion, rest, visual_thr = ctx['silences'], ctx['scenes'], ctx['motion'], ctx['rest'], ctx['visual_thr']
        words = refine_words(words_raw, silences, scenes['cuts'])
        upto = dur if state == 'done' else (done or 0.0)
        speech = words + (speech_proxy(silences, upto, dur) if info['has_audio'] and upto < dur else [])
        keep, dead, visual = suggest(scenes['shots'], sorted(speech, key=lambda w: w['s']), motion, dur, min(info['fps'], 60), visual_thr,
                                     silences if info['has_audio'] else None)
        after = sum(k['e'] - k['s'] for k in keep)
        shots = []; wi = 0
        for sh in scenes['shots']:
            ws = []
            while wi < len(words) and (words[wi]['s'] + words[wi]['e']) / 2 < sh['e']:
                if (words[wi]['s'] + words[wi]['e']) / 2 >= sh['s']: ws.append(words[wi]['w'])
                wi += 1
            shots.append({**sh, 'text': ' '.join(ws), 'motion': round(motion_in(motion, sh['s'], sh['e']), 2)})
        removed = {}
        for d in dead: removed[d['kind']] = round(removed.get(d['kind'], 0) + d['e'] - d['s'], 2)
        sheets = ctx.get('sheets') or {'sheets': [], 'shot_sheets': [], 'sheet_step': None}
        return {'video': str(video), 'signature': sig, 'probe': info, 'language': tr['language'], 'language_prob': tr['prob'],
                'model': tr.get('model', model), 'transcriber': {'backends': tr.get('backends')},
                'transcript_state': state, 'transcript_done': round(upto, 2), 'scan_state': 'done',
                'duration': round(dur, 3), 'long': dur > LONG, 'shots': shots, 'cuts': scenes['cuts'],
                'silences': silences, 'words': words, 'transcript': tr['segments'],
                'motion': {'bin': MOTION_BIN, 'values': motion, 'rest': round(rest, 2), 'visual_threshold': visual_thr},
                'suggested_keep': keep, 'dead_air': dead, 'kept_visual_silences': visual,
                'removed': {**removed, 'total': round(dur - after, 2)},
                'duration_after': round(after, 3), 'sheets': sheets['sheets'], 'shot_sheets': sheets['shot_sheets'],
                'sheet_step': sheets['sheet_step'], 'web_proxy': str(proxy) if proxy and proxy.exists() else None,
                'files': {k: str(wd / f) for k, f in [('audio', 'audio16k.wav'), ('words', 'words.json'), ('transcript', 'transcript.json'),
                                                       ('silences', 'silences.json'), ('scenes', 'scenes.json')]}}

    with ThreadPoolExecutor(3) as ex:
        jt = ex.submit(timed, 'transcribe', t_transcript, times)
        js = ex.submit(timed, 'silences', lambda: cached_stage('silences', lambda: detect_silences(wav, dur) if info['has_audio'] else [], wd / 'silences.json'), times)
        jv = ex.submit(timed, 'video', t_video, times)
        silences, (raw, scenes) = js.result(), jv.result()
        if isinstance(raw, list): raw = {'fps': min(info['fps'], 60), 'diffs': raw}      # cache from the previous version
        motion = bin_motion(raw['diffs'], raw['fps'], scenes['cuts'], dur)
        # "something is happening" = clearly above this clip's own resting level (a still talking head)
        rest = float(np.percentile([m for m in motion if m > 0] or [0], 30))
        ctx.update(silences=silences, scenes=scenes, motion=motion, rest=rest, visual_thr=round(max(0.9, rest * 1.8), 2)); base.set()
        tr, words_raw = jt.result()

    if tr is None:                                   # 'later': the words come from a second run (--transcript only)
        a = build({'language': None, 'prob': 0, 'model': model, 'segments': []}, [], 'none')
        save_atomic(wd / 'analysis.json', a); progress(100, 'video read (the words when asked for)')
        times['total'] = time.perf_counter() - t0
        return a, times

    def t_sheets():
        if cache.ok('sheets', f'{sig}:{tkey}', wd / 'sheets.json'): return load_json(wd / 'sheets.json')
        if info.get('audio_only'): return {'sheets': [], 'shot_sheets': [], 'sheet_step': None}
        if not frames_kept(): video_pass(video, info, frames_dir)
        r = build_sheets(frames_dir, wd / 'sheets', dur, build(tr, words_raw, 'done')['shots']); save_json(wd / 'sheets.json', r)
        cache.mark('sheets', f'{sig}:{tkey}'); return r
    progress(90, 'building review sheets')
    ctx['sheets'] = timed('sheets', t_sheets, times)
    shutil.rmtree(frames_dir, ignore_errors=True)                                  # review frames are scratch
    a = build(tr, words_raw, 'done')
    save_atomic(wd / 'analysis.json', a); progress(100, 'analysis done')
    times['total'] = time.perf_counter() - t0
    return a, times


def summary(a, times, show=12):
    p = a['probe']; long = a.get('long'); f = hms if long else (lambda t: f'{t:6.2f}')
    tr = a.get('transcriber') or {}
    print(f"\n{Path(a['video']).name}  {p['w']}x{p['h']} @ {p['fps']:.2f}fps  {hms(a['duration'])}  language={a['language']} ({a['language_prob']})"
          + (f"  [whisper {a['model']} on {', '.join(tr['backends'])}]" if tr.get('backends') else '')
          + ('  (no words: transcribe with --transcript only)' if a.get('transcript_state') == 'none' and a['probe'].get('has_audio') else ''))
    print(f"motion: rest {a['motion']['rest']}  visual threshold {a['motion']['visual_threshold']}")
    shots = a['shots']; n = len(shots)
    print(f"\nSHOTS ({n})" + (f" - first {show}; all in analysis.json and sheets/shots_*.png" if long and n > show else ''))
    for i, s in enumerate(shots[:show if long else n], 1):
        text = s['text'] or '(no speech)'
        if long and len(text) > 90: text = text[:87] + '...'
        print(f"  {i}. {f(s['s'])}-{f(s['e'])}  motion {s['motion']:5.2f}  {text}")
    dead = a['dead_air']; rm = a.get('removed', {})
    print(f"\nPROPOSED CUTS ({len(dead)}): " + '  '.join(f"{k} {v:.1f}s" for k, v in rm.items() if k != 'total'))
    for d in dead[:show if long else len(dead)]:
        print(f"  - {f(d['s'])}-{f(d['e'])}  {d['e'] - d['s']:.2f}s  {d['reason']}  motion {d['motion']}")
    if long and len(dead) > show: print(f"  ... {len(dead) - show} more in analysis.json (dead_air)")
    vis = a['kept_visual_silences']
    if vis:
        print(f'KEPT SILENCES ({len(vis)}, something is happening on screen)')
        for d in vis[:show if long else len(vis)]:   # kept for motion ('motion') or for its sound ('silent')
            why = f"motion {d['motion']}" if 'motion' in d else f"sound (silent {d.get('silent')})"
            print(f"  + {f(d['s'])}-{f(d['e'])}  {d['where']}  {why}")
        if long and len(vis) > show: print(f"  ... {len(vis) - show} more in analysis.json (kept_visual_silences)")
    keep = a['suggested_keep']
    print(f'\nSUGGESTED KEEP ({len(keep)} segments)')
    if long:
        print('  ' + '  '.join(f"{hms(k['s'])}-{hms(k['e'])}" for k in keep[:show]) + (f'  ... +{len(keep) - show} (analysis.json)' if len(keep) > show else ''))
    else:
        print('  ' + '  '.join(f"{k['s']:.2f}-{k['e']:.2f}" for k in keep))
    print(f"\nTOTAL {hms(a['duration'])} -> {hms(a['duration_after'])}  (removes {rm.get('total', 0):.1f}s)")
    sh = a.get('sheets', []); ss = a.get('shot_sheets', [])
    print(f"sheets: {len(sh)} tile sheets (every {a.get('sheet_step')}s)" + (f", {len(ss)} shot sheets" if ss else ''))
    print('timings: ' + '  '.join(f'{k} {v:.1f}s' for k, v in times.items()))
    print(f"files: {Path(a['video']).parent / (Path(a['video']).stem + '.studio')}")


def main():
    from .common import emit, json_cli, workdir
    as_json = json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('--model', default='small'); ap.add_argument('--lang'); ap.add_argument('--force', action='store_true')
    ap.add_argument('--device', default='auto', choices=['auto', 'cpu', 'cuda', 'ov-gpu', 'ov-npu', 'ov-cpu', 'mlx'],
                    help='transcription backend (auto: the plan this machine measured, see studio.hw)')
    ap.add_argument('--transcript', default='now', choices=['now', 'later', 'only'],
                    help='later: everything but the words (seconds); only: the words of a "later" analysis')
    ap.add_argument('--probe-only', action='store_true', help='the import: probe and write a placeholder analysis.json (seconds)')
    ap.add_argument('--fast', action='store_true', help=argparse.SUPPRESS)          # older callers: decoding is greedy now
    ap.add_argument('--batched', default='auto', help=argparse.SUPPRESS)
    a = ap.parse_args()
    if not as_json:
        try: sys.stdout.reconfigure(encoding='utf-8')
        except Exception: pass
    res, times = analyze(a.video, a.model, a.lang, a.force, a.device, a.transcript, log=lambda *x: print(*x, flush=True), probe_only=a.probe_only)
    if not a.probe_only: summary(res, times)                                          # human summary (stderr in --json mode)
    emit('result', ok=True, analysis=str(workdir(a.video) / 'analysis.json'), duration=res.get('duration'),
         language=res.get('language'), shots=len(res.get('shots', [])), duration_after=res.get('duration_after'),
         transcript=res.get('transcript_state'))


if __name__ == '__main__':
    from .common import run_cli
    run_cli(main)
