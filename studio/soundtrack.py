"""Live soundtrack for the editor's player: the export's music + sound design + media-clip sound, WITHOUT the voice.

    python -m studio.soundtrack <cut.mp4> <plan.json> <out_dir> [--chunk 10] [--json]
    python -m studio.soundtrack --serve [--json]          worker: one JSON request per stdin line (see serve())
    python -m studio.soundtrack --bank <dir> [--sounds '[["pop", {"f0": 900}], ...]']   samples for the instant layer

The player plays the cut's own voice from the <video> element and this stem with WebAudio on the same clock. The stem
is made by the SAME chain as the export (studio.render.mix_audio -> studio.master.master): music arranged to the edit,
levelled to the voice, carved and ducked under it, the sound-effect bus, the media clips' sound, the glue compressor
keyed on the whole mix and the master's level + two-stage true-peak limiter. Every part gets exactly the gain the
whole mix got (the glue gain is read by keying a constant through the same compressor; the limiter gain is returned by
voice.level), so  voice part + stem == the export's master, sample for sample, before the final encode.

Output (out_dir):
  manifest.json   duration, chunks, loudness of the full mix, the voice gain curve (export voice part / cut audio, dB
                  every 50 ms: the player applies it to the <video> sound), the bus gain curve (glue x level, dB every
                  50 ms: the player's instant sound-effect layer uses it) and the sound-effect events
  c_000.flac ...  4-channel 16-bit FLAC chunks of `chunk` seconds: [bed L, bed R, fx L, fx R]
                  bed = music + media-clip sound, fx = sound effects (the player can swap fx for its live layer)

Fast on a weak laptop: the voice stage, the music arrangement, its loudness, the ducking curve and every synthesized
sound are cached (memory in the worker, disk in <cut>.studio/soundtrack_cache), so an edit that moves a clip only
re-renders the sound-effect bus and runs the mix. --serve keeps one Python process warm (no import cost per edit).
"""
import argparse, hashlib, json, math, os, shutil, sys, tempfile, threading, time, wave
from pathlib import Path

import numpy as np

from .common import emit, json_cli, log as _log, probe, run, run_cli, signature, workdir

SR = 48000
CURVE_RATE = 100                     # gain curves: one value per 10 ms
FORMAT = 1                           # manifest format (bump when the stem layout changes)
_MEM = {}                            # worker-lifetime caches (one project's voice at a time: bounded memory)


class Canceled(Exception):
    pass


def _h(*parts):
    return hashlib.sha1(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()[:16]


def _cache_dir(cut):
    d = workdir(cut) / 'soundtrack_cache'; d.mkdir(exist_ok=True); return d


def _remember(kind, key, value, keep=1):
    """In-memory cache with `keep` entries per kind (the voice of an 11-minute video is ~250 MB: keep one)."""
    slot = _MEM.setdefault(kind, {})
    slot[key] = value
    while len(slot) > keep: slot.pop(next(iter(slot)))
    return value


def _recall(kind, key):
    return _MEM.get(kind, {}).get(key)


def _prune(folder, prefix, keep_key, keep=3):
    """Keep the newest `keep` cache files of a kind (plus the one in use)."""
    files = sorted(folder.glob(prefix + '*'), key=lambda p: p.stat().st_mtime, reverse=True)
    for f in files[keep:]:
        if keep_key not in f.name: f.unlink(missing_ok=True)


def _load_f32(path):
    """Stereo float32 [N, 2] of a 48 kHz WAV. Float / 16 / 24-bit PCM WAVs are read directly (no ffmpeg start: the
    stem reads several per build); anything else goes through voice.load_audio."""
    x = _read_wav(path)
    if x is not None: return x
    from . import voice as V
    return V.load_audio(path, mono=False)


def _read_wav(path):
    import struct
    try: b = Path(path).read_bytes()
    except OSError: return None
    if b[:4] != b'RIFF' or b[8:12] != b'WAVE': return None
    i = 12; fmt = None
    while i + 8 <= len(b):
        cid, size = b[i:i + 4], struct.unpack('<I', b[i + 4:i + 8])[0]; body = i + 8
        if cid == b'fmt ':
            fmt = list(struct.unpack('<HHIIHH', b[body:body + 16]))
            if fmt[0] == 0xFFFE and size >= 26: fmt[0] = struct.unpack('<H', b[body + 24:body + 26])[0]   # extensible: sub-format
        elif cid == b'data':
            if not fmt: return None
            tag, ch, sr, _, _, bits = fmt
            if sr != SR: return None
            raw = b[body:body + min(size, len(b) - body)] if size not in (0, 0xFFFFFFFF) else b[body:]
            if tag == 3 and bits == 32: x = np.frombuffer(raw[:len(raw) // 4 * 4], '<f4')
            elif tag == 1 and bits == 16: x = np.frombuffer(raw[:len(raw) // 2 * 2], '<i2').astype(np.float32) / 32768
            elif tag == 1 and bits == 24:
                u = np.frombuffer(raw[:len(raw) // 3 * 3], np.uint8).reshape(-1, 3).astype(np.int32)
                v = u[:, 0] | (u[:, 1] << 8) | (u[:, 2] << 16); x = (np.where(v >= 1 << 23, v - (1 << 24), v) / float(1 << 23)).astype(np.float32)
            else: return None
            x = x[:len(x) // ch * ch].reshape(-1, ch)
            if ch == 1: return np.repeat(x, 2, 1).astype(np.float32)        # (a mono file: both sides, no pan law)
            return np.ascontiguousarray(x[:, :2], np.float32)
        i = body + size + (size & 1)
    return None


def _wav_f32(path, x):
    from . import voice as V
    V.save_wav(path, x)


# ---------- cached stages ----------
def voice_part(cut, audio, tmp, log=_log):
    """The voice as the master hears it (studio.master.voice_stage) + its measurements, cached by cut and settings."""
    from . import master as M, voice_dsp as D
    from .render import code_version, AUDIO_CODE
    key = _h('voice', signature(cut), audio, code_version(AUDIO_CODE))
    hit = _recall('voice', key)
    if hit: return hit
    cd = _cache_dir(cut); wavf = cd / f'voice_{key}.wav'; meta = cd / f'voice_{key}.json'
    if wavf.exists() and meta.exists():
        info = json.loads(meta.read_text(encoding='utf-8')); vx = _load_f32(wavf)
    else:
        vx, _ = M.voice_stage(cut, audio, tmp, log)
        nf, sp = M.noise_and_speech(vx)
        info = {'nf': nf, 'sp': sp, 'vlufs': float(D.loudness(vx)), 'voice_lufs': M.integrated(cut)[0]}
        part = wavf.with_suffix('.part.wav'); _wav_f32(part, vx); os.replace(part, wavf)
        meta.write_text(json.dumps(info), encoding='utf-8')
        _prune(cd, 'voice_', key, keep=4)
    os.utime(wavf)
    return _remember('voice', key, {'key': key, 'vx': vx, 'path': str(wavf), **info})


def cut_audio(cut):
    """The cut's own sound (what the player's <video> element plays), stereo float, cached in memory."""
    key = signature(cut)
    hit = _recall('cut', key)
    if hit is not None: return hit
    return _remember('cut', key, _load_f32(cut))


def track_info(track):
    """studio.music.analyse(track), cached by file content (memory + disk next to the music cache)."""
    from .music import analyse
    key = _h('analyse', signature(track))
    hit = _recall('analyse', key)
    if hit: return hit
    f = Path(tempfile.gettempdir()) / 'rs_soundtrack_analyse' / f'{key}.json'
    if f.exists(): a = json.loads(f.read_text(encoding='utf-8'))
    else:
        a = analyse(track); f.parent.mkdir(exist_ok=True); f.write_text(json.dumps(a), encoding='utf-8')
    return _remember('analyse', key, a, keep=8)


def music_part(cut, plan, mcfg, duration, log=_log):
    """(arranged music [N, 2] at unity gain, its integrated loudness), cached by everything arrange() reads."""
    from .music import arrange, music_marks
    from .master import integrated
    from .render import code_version, AUDIO_CODE
    on = lambda v: str(v).lower() in ('1', 'true', 'yes')
    hits, drops = music_marks(plan, mcfg)
    opts = dict(ending=mcfg.get('ending', 'fade'), build=on(mcfg.get('build')), builds=mcfg.get('builds') or (),
                stops=mcfg.get('stops') or (), stop_len=float(mcfg.get('stop_len', 0.6)))
    key = _h('music', signature(mcfg['file']), round(duration, 4), hits, drops, opts, code_version(AUDIO_CODE))
    hit = _recall('music', key)
    if hit: return hit
    cd = _cache_dir(cut); wavf = cd / f'music_{key}.wav'; meta = cd / f'music_{key}.json'
    if wavf.exists() and meta.exists():
        lufs = json.loads(meta.read_text(encoding='utf-8'))['lufs']
    else:
        part = cd / f'music_{key}.part.wav'
        arrange(mcfg['file'], part, duration, hits, drops, log=log, info=track_info(mcfg['file']), **opts)
        lufs = integrated(part)[0]; os.replace(part, wavf); meta.write_text(json.dumps({'lufs': lufs}), encoding='utf-8')
        _prune(cd, 'music_', key, keep=6)
    os.utime(wavf)
    return _remember('music', key, {'key': key, 'x': _load_f32(wavf), 'lufs': lufs, 'path': str(wavf)}, keep=2)


def duck_curve(v, n, dk):
    """master's speech-keyed music ducking gain for this voice, cached."""
    from . import audio_fx as AF
    key = (v['key'], n, json.dumps(dk, sort_keys=True))
    hit = _recall('duck', key)
    if hit is not None: return hit
    return _remember('duck', key, AF.duck_gain(v['vx'], n, dk['depth'], dk['attack'], dk['release'], dk['hold']), keep=2)


def _disk_synth(cut):
    """Make studio.sfx keep every synthesized sound on disk too (a new worker reuses them; synthesis is the slow part)."""
    from . import sfx as SFX
    if getattr(SFX._synth, '_disk', None): return
    base = SFX._synth
    folder = Path(tempfile.gettempdir()) / 'rs_soundtrack_synth'; folder.mkdir(exist_ok=True)
    from .render import code_version
    ver = code_version(('sfx.py',))

    def synth(name, items):
        f = folder / f'{name}_{_h(ver, name, items)}.npy'
        if f.exists():
            try: return np.load(f)
            except (OSError, ValueError): pass
        x = base(name, items)
        try: np.save(f, x)
        except OSError: pass
        return x
    cached = __import__('functools').lru_cache(maxsize=512)(synth)
    cached._disk = True
    SFX._synth = cached


# ---------- the stem ----------
def _curve_db(num, den=None, rate=CURVE_RATE, floor=-55.0):
    """dB curve every 1/rate s: RMS of num (/ RMS of den). With den, windows where den is quiet take the neighbours'
    value (no gain jumps in pauses)."""
    w = SR // rate; n = max(1, -(-len(num) // w))
    def rms(x):
        x = x.mean(1) if x.ndim > 1 else x
        x = np.pad(x, (0, n * w - len(x)))
        return np.sqrt((x.reshape(n, w).astype(np.float64) ** 2).mean(1) + 1e-20)
    a = rms(num)
    if den is None: return 20 * np.log10(a)
    b = rms(den); db = 20 * np.log10(a / b); ok = 20 * np.log10(b) > floor
    if not ok.any(): return np.zeros(n)
    idx = np.arange(n); db = np.interp(idx, idx[ok], db[ok])
    return np.clip(db, -60, 30)


def build(cut, plan, out_dir, chunk=10.0, log=_log, cancel=lambda: False, debug=None):
    """Write the soundtrack stem of `plan` (path or dict) for `cut` into out_dir; returns the manifest."""
    from . import master as M, sfx as SFX, media_clip as MC, voice as V, voice_dsp as D
    from .render import plan_meta, load_plan, sound_parts, bed_db
    import inspect
    T = {}; t0 = time.perf_counter()
    def lap(k):
        nonlocal t0
        if cancel(): raise Canceled()
        T[k] = round(time.perf_counter() - t0, 3); t0 = time.perf_counter()
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix='rs_stem_'))
    try:
        pk = ('probe', signature(cut)); info = _recall('probe', pk) or _remember('probe', pk, probe(cut), keep=4)
        duration = float(info['dur']); N = int(round(duration * SR))
        meta = plan_meta(plan); pl = load_plan(plan); MC.attach(pl, cut)
        ev, mcfg, lane = sound_parts(pl, meta); on = lambda v: str(v).lower() in ('1', 'true', 'yes')
        lap('plan')
        audio = meta.get('audio') if meta.get('audio') else None
        v = voice_part(cut, audio, tmp, log); vx = v['vx']; n = len(vx)
        lap('voice')
        # music: arranged, levelled to the voice (mix_audio), ducked on the speech (master)
        music_wav = None; music_db = float(meta.get('music_db', -22)); dk = M.duck_settings({k: x for k, x in mcfg.items() if k.startswith('duck_')}, float(mcfg.get('duck', 4)))
        speech_duck = False
        if mcfg.get('file') and os.path.exists(str(mcfg['file'])):
            m = music_part(cut, pl, mcfg, duration, log)
            music_db = (v['voice_lufs'] - float(mcfg.get('under_voice', 9))) - m['lufs'] + float(lane('music').get('gain_db', 0) or 0)
            mx = m['x']
            if len(mx): mx = np.tile(mx, (n // len(mx) + 1, 1))[:n]
            speech_duck = dk['mode'] != 'compressor'
            if speech_duck: mx = mx * duck_curve(v, len(mx), dk)[:, None]
            music_wav = tmp / 'music_in.wav'; _wav_f32(music_wav, mx); del mx
        lap('music')
        # sound effects (+ the media clips' sound, which the export mixes into the same bus)
        _disk_synth(cut)
        kw = {'sample_dir': meta.get('sfx_dir')} if 'sample_dir' in inspect.signature(SFX.render_track).parameters else {}
        if lane('sfx').get('gain_db'): kw['bus_db'] = float(lane('sfx')['gain_db'])
        sfx_wav = SFX.render_track(ev, duration, tmp / 'sfx.wav', **kw) if ev else None
        fx = _load_f32(sfx_wav) if sfx_wav else np.zeros((0, 2), np.float32)
        heard = MC.audible(pl); media = None
        if heard:
            bed = MC.audio_bed(heard, duration, tmp / 'media.wav', tl=MC.timeline_of(cut),
                               voice_lufs=v['voice_lufs'] if v['voice_lufs'] > -60 else None, tracks=meta.get('tracks'), log=log)
            media = _load_f32(bed) if bed else None
        bus = None
        if sfx_wav or media is not None:                       # exactly what mix_audio hands the master as `sfx`
            L = max(len(fx), len(media) if media is not None else 0); bus = np.zeros((L, 2), np.float32)
            bus[:len(fx)] += fx
            if media is not None: bus[:len(media)] += media
            bus_wav = tmp / 'bus.wav'; _wav_f32(bus_wav, bus)
        lap('sfx')
        # the master's mix graph, plus the glue gain itself (a constant keyed through the same compressor)
        gate_db = min(v['sp'] - 12, max(v['nf'] + 6, -60))
        vpath = v['path']; vdb = bed_db(lane('voice'))
        if vdb:
            vpath = str(tmp / 'voice_bed.wav'); _wav_f32(vpath, vx * np.float32(M.bed_gain(vdb)))
        graph = M.mix_graph(bus is not None, music_wav is not None, 10 ** (gate_db / 20), music_db, float(mcfg.get('duck', 4)),
                            float(mcfg.get('carve', 4)), glue_thr_db=v['vlufs'] - 4, sidechain=not speech_duck, stems=True)
        mlabel = '[duck]' if (music_wav is not None and not speech_duck) else '[mus]'
        ins = ['-i', vpath] + (['-i', str(bus_wav)] if bus is not None else []) + (['-i', str(music_wav)] if music_wav is not None else [])
        spec = graph.split('[pre]acompressor=')[1].split('[mix]')[0]
        extra = f';aevalsrc=1|1:c=stereo:s={SR}:d={n / SR:.6f}[one];[one][k_one]sidechaincompress={spec}[glue]'
        # one more key branch for the constant: widen the asplit after amix
        parts = graph.split(';')
        for i, p in enumerate(parts):
            if '[pre]' in p and 'asplit=' in p:
                cnt = int(p.split('asplit=')[1].split('[')[0])
                parts[i] = p.replace(f'asplit={cnt}[pre]', f'asplit={cnt + 1}[pre][k_one]')
        graph = ';'.join(parts) + extra
        mus_out = mlabel.strip('[]')
        for lab in ('voice', 'fx', 'mus', 'duck'):                 # per-part outputs not read here
            if f'[s_{lab}]' in graph and not (music_wav is not None and lab == mus_out): graph += f';[s_{lab}]anullsink'
        outs = ['-map', '[mix]', '-c:a', 'pcm_f32le', str(tmp / 'pre.wav'), '-map', '[glue]', '-c:a', 'pcm_f32le', str(tmp / 'glue.wav')]
        if music_wav is not None: outs += ['-map', f'[s_{mus_out}]', '-c:a', 'pcm_f32le', str(tmp / 'mus_g.wav')]
        # the music after its carve / level / duck, before the glue: one more tap on the graph
        if music_wav is not None:
            graph = graph.replace(f'[{mus_out}]asplit=2[{mus_out}_a][{mus_out}_b]', f'[{mus_out}]asplit=3[{mus_out}_a][{mus_out}_b][{mus_out}_tap]')
            outs += ['-map', f'[{mus_out}_tap]', '-c:a', 'pcm_f32le', str(tmp / 'mus_in.wav')]
        run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', graph, *outs])
        lap('mix')
        x = _load_f32(tmp / 'pre.wav'); g = _load_f32(tmp / 'glue.wav')[:, 0]
        target = M.PRESETS.get(meta.get('loudness', 'loud')) if isinstance(meta.get('loudness', 'loud'), str) else float(meta['loudness'])
        target = -10.0 if target is None else target
        ceiling = min(float(meta.get('ceiling', -1.0)), M.HARD_MAX_TP)
        linfo = {}; y = V.level(x, target, ceiling - 0.3, info=linfo, two_stage=True, keep_gain=True)   # exactly the master's
        G = linfo['gain'][:len(x)].astype(np.float32)
        gn = np.ones(len(x), np.float32); gn[:min(len(g), len(x))] = g[:len(x)]
        GT = G * gn                                             # glue x level: what every part of the mix got
        lap('level')
        mus = _load_f32(tmp / 'mus_in.wav') if music_wav is not None else None
        glue_err = 0.0                                          # the glue curve read through the constant == the compressor's
        if mus is not None:
            mg = _load_f32(tmp / 'mus_g.wav'); m_ = min(len(mg), len(mus), len(gn))
            glue_err = float(np.abs(mg[:m_] - mus[:m_] * gn[:m_, None]).max()) if m_ else 0.0
        stem = np.zeros((len(x), 4), np.float32)
        if mus is not None: stem[:min(len(mus), len(x)), 0:2] += mus[:len(x)] * GT[:min(len(mus), len(x)), None]
        if media is not None: stem[:min(len(media), len(x)), 0:2] += media[:len(x)] * GT[:min(len(media), len(x)), None]
        if sfx_wav: stem[:min(len(fx), len(x)), 2:4] += fx[:len(x)] * GT[:min(len(fx), len(x)), None]
        # the voice part the export plays = full master - stem (exact by construction); compare it to the cut's sound
        vo = y - stem[:, 0:2] - stem[:, 2:4]
        ca = cut_audio(cut)[:len(vo)]
        vcurve = _curve_db(vo, ca)
        muted_voice = vdb == float('-inf')
        vgain = (D.loudness(vo) - D.loudness(ca)) if not muted_voice and len(ca) else 0.0
        full_lufs = float(D.loudness(y)); full_tp = float(linfo.get('true_peak', 0.0))
        if debug is not None: debug.update(master=y, stem=stem)
        stem_lufs = float(D.loudness(stem[:, 0:2] + stem[:, 2:4])) if stem.any() else -70.0
        lap('parts')
        # chunks: 4-channel 16-bit FLAC, sample-exact lengths (frame size divides the chunk)
        for f in out.glob('c_*.flac'): f.unlink(missing_ok=True)
        frames = int(round(chunk * SR)); fs = 4800 if frames % 4800 == 0 else 4096
        q = np.clip(stem, -1, 1)
        enc = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '4', '-i', '-', '-c:a', 'flac', '-sample_fmt', 's16',
               '-frame_size', str(fs), '-f', 'segment', '-segment_time', f'{chunk:.6f}', '-reset_timestamps', '1', str(out / 'c_%03d.flac')]
        import subprocess
        r = subprocess.run(enc, input=np.ascontiguousarray(q).tobytes(), capture_output=True)
        if r.returncode: raise RuntimeError('chunk encode failed: ' + r.stderr.decode(errors='ignore')[-400:])
        nch = -(-len(stem) // frames)
        chunks = [{'file': f'c_{i:03d}.flac', 'start': round(i * frames / SR, 6), 'frames': min(frames, len(stem) - i * frames)} for i in range(nch)]
        lap('encode')
        man = {'format': FORMAT, 'duration': round(len(stem) / SR, 6), 'sr': SR, 'channels': ['bed_l', 'bed_r', 'fx_l', 'fx_r'],
               'chunk': chunk, 'chunks': chunks, 'lufs': round(full_lufs, 2), 'true_peak': round(full_tp, 2), 'target': target,
               'ceiling': ceiling, 'stem_lufs': round(stem_lufs, 2), 'voice_gain_db': None if muted_voice else round(float(vgain), 2),
               'voice_muted': muted_voice, 'curve_rate': CURVE_RATE,
               'voice_curve': [round(float(c), 1) for c in vcurve] if not muted_voice else [],
               'bus_curve': [round(float(c), 1) for c in 20 * np.log10(np.maximum(_rms_blocks(GT), 1e-6))],
               'has_music': mus is not None, 'has_sfx': bool(sfx_wav), 'has_media': media is not None,
               'events': [[round(float(t), 4), nm, {k: (list(v_) if isinstance(v_, tuple) else v_) for k, v_ in kw_.items()}, round(float(gd), 2)] for t, nm, kw_, gd in ev],
               'glue_err': round(glue_err, 6), 'sfx_bus_db': float(lane('sfx').get('gain_db', 0) or 0),
               'beds': {k: (None if bed_db(lane(k)) == float('-inf') else bed_db(lane(k))) for k in ('voice', 'music', 'sfx')},   # None = muted
               'timings': T}
        (out / 'manifest.json.part').write_text(json.dumps(man), encoding='utf-8')
        os.replace(out / 'manifest.json.part', out / 'manifest.json')
        return man
    finally:
        if not os.environ.get('RS_STEM_KEEP'): shutil.rmtree(tmp, ignore_errors=True)
        else: _log('kept', tmp)


def _rms_blocks(g, rate=CURVE_RATE):
    w = SR // rate; n = max(1, -(-len(g) // w)); x = np.pad(g, (0, n * w - len(g)), mode='edge')
    return x.reshape(n, w).mean(1)


# ---------- sample bank (the player's instant layer) ----------
def num_key(v):
    """Number formatting shared with the editor (web/src/preview/audio/events.ts soundKey)."""
    s = f'{float(v):.4f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def sound_key(name, kw):
    """'pop|f0=900|f1=320' - a sound with its parameters (seed and vary excluded: the bank holds the canonical sound)."""
    parts = []
    for k in sorted(kw or {}):
        if k in ('seed', 'vary'): continue
        v = kw[k]
        parts.append(f'{k}=' + (','.join(num_key(a) for a in v) if isinstance(v, (list, tuple)) else num_key(v) if isinstance(v, (int, float)) else str(v)))
    return '|'.join([name] + parts)


def write_wav16(path, x):
    q = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(q.tobytes())


def bank(folder, sounds=None, log=_log):
    """Canonical (seed 0, no variation) sample of every sound in its default form, plus `sounds` [(name, kw)], as
    16-bit stereo WAVs named by sound_key hash; index.json maps sound_key -> {file, moment}."""
    from . import sfx as SFX
    folder = Path(folder); folder.mkdir(parents=True, exist_ok=True)
    idx_f = folder / 'index.json'
    idx = json.loads(idx_f.read_text(encoding='utf-8')) if idx_f.exists() else {}
    want = [(n, {}) for n in SFX.SOUNDS] + [(n, dict(k or {})) for n, k in (sounds or [])]
    made = 0
    for name, kw in want:
        if name not in SFX.SOUNDS: continue
        d = SFX._defaults(name)
        kw = {k: (tuple(v) if isinstance(v, list) else v) for k, v in kw.items() if k in d and k != 'seed'}
        key = sound_key(name, kw)
        if key in idx and (folder / idx[key]['file']).exists(): continue
        x = SFX._synth(name, tuple(sorted({**kw, 'seed': 0}.items())))
        f = f'{name}_{hashlib.sha1(key.encode()).hexdigest()[:10]}.wav'
        write_wav16(folder / f, x)
        idx[key] = {'file': f, 'moment': round(SFX.moment(name, kw), 5), 'frames': int(len(x))}; made += 1
    if made:
        (folder / 'index.json.part').write_text(json.dumps(idx), encoding='utf-8'); os.replace(folder / 'index.json.part', idx_f)
    return {'index': idx, 'made': made}


# ---------- worker ----------
def serve():
    """JSON lines on stdin: {"id": "...", "cut": path, "plan": path|object, "out": dir, "chunk"?: s, "bank"?: dir}
    -> {"event": "result", "id", "ok", "manifest"|"error", "seconds"}; {"cancel": id} stops that request at the next
    stage. One request at a time (the server keeps only the newest one waiting)."""
    import queue, subprocess
    # stdin carries the requests: children (ffmpeg reads its stdin for keys) must never inherit it
    _init = subprocess.Popen.__init__
    def _no_stdin(self, *a, **k):
        if k.get('stdin') is None: k['stdin'] = subprocess.DEVNULL
        _init(self, *a, **k)
    subprocess.Popen.__init__ = _no_stdin
    q = queue.Queue(); canceled = set(); lock = threading.Lock()
    def reader():
        for line in sys.stdin:
            try: m = json.loads(line)
            except ValueError: continue
            if 'cancel' in m:
                with lock: canceled.add(str(m['cancel']))
            else: q.put(m)
        q.put(None)
    threading.Thread(target=reader, daemon=True).start()
    out = sys.stdout
    def send(o): out.write(json.dumps(o, default=str) + '\n'); out.flush()
    from . import render, master, sfx, music, media_clip  # noqa: F401  (warm: the first edit pays no import)
    send({'event': 'ready', 'pid': os.getpid()})
    while True:
        m = q.get()
        if m is None: return
        rid = str(m.get('id', '')); t = time.perf_counter()
        is_canceled = lambda: rid in canceled
        try:
            if m.get('bank'):
                r = bank(m['bank'], m.get('sounds'), log=lambda *a, **k: None)
                send({'event': 'result', 'id': rid, 'ok': True, 'bank': r['index'], 'seconds': round(time.perf_counter() - t, 3)})
            else:
                man = build(m['cut'], m['plan'], m['out'], float(m.get('chunk', 10)), log=lambda *a, **k: None, cancel=is_canceled)
                send({'event': 'result', 'id': rid, 'ok': True, 'manifest': man, 'seconds': round(time.perf_counter() - t, 3)})
        except Canceled:
            send({'event': 'result', 'id': rid, 'ok': False, 'canceled': True, 'seconds': round(time.perf_counter() - t, 3)})
        except BaseException as ex:                                       # noqa: BLE001 - reported to the server
            import traceback
            send({'event': 'result', 'id': rid, 'ok': False, 'error': f'{type(ex).__name__}: {ex}', 'detail': traceback.format_exc()[-1500:]})
        finally:
            with lock: canceled.discard(rid)


def live_mix(cut, stem_dir, man=None):
    """What the editor's player plays, offline: the cut's sound through the voice gain curve (linear ramps between the
    50 ms points, as WebAudio's setValueCurveAtTime does) + the decoded stem chunks. Stereo float [N, 2]."""
    from . import voice as V
    d = Path(stem_dir); man = man or json.loads((d / 'manifest.json').read_text(encoding='utf-8'))
    pcm = [_ffmpeg_pcm(d / c['file'], 4) for c in man['chunks']]
    stem = np.concatenate(pcm, 0) if pcm else np.zeros((0, 4), np.float32)
    ca = cut_audio(cut)[:len(stem)]
    n = min(len(ca), len(stem))
    if man.get('voice_muted'): vg = np.zeros(n, np.float32)
    else:
        cur = np.asarray(man['voice_curve'], np.float64); rate = man['curve_rate']
        lin = 10 ** (cur / 20); tc = (np.arange(len(cur)) + 0.5) / rate
        vg = np.interp(np.arange(n) / SR, tc, lin).astype(np.float32)
    return ca[:n] * vg[:, None] + stem[:n, 0:2] + stem[:n, 2:4], stem[:n]


def _ffmpeg_pcm(path, ch):
    import subprocess
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', str(ch), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(pcm, np.float32).reshape(-1, ch)


def _lag(a, b, max_lag):
    """Lag (samples) that best aligns b to a (b delayed by +lag), by FFT cross-correlation of mono signals."""
    n = 1 << int(math.ceil(math.log2(len(a) + len(b))))
    A = np.fft.rfft(a, n); B = np.fft.rfft(b, n); c = np.fft.irfft(A * np.conj(B), n)
    c = np.concatenate([c[-max_lag:], c[:max_lag + 1]]); return int(np.argmax(c)) - max_lag


def capture_parity(cut, stem_dir, export_file, capture_wav, t0, fps=30.0):
    """A recording of the editor's live output (the player's output tap, started at edit time ~t0) vs the export:
    where the voice and the stem sit in it (cross-correlation against the cut's sound and the stem), their offset from
    each other (must be within one frame), and the loudness of the recording vs the same stretch of the export."""
    from . import voice as V, voice_dsp as D
    cap = _load_f32(capture_wav); ex = V.load_audio(export_file, mono=False)
    d = Path(stem_dir); man = json.loads((d / 'manifest.json').read_text(encoding='utf-8'))
    stem = np.concatenate([_ffmpeg_pcm(d / c['file'], 4) for c in man['chunks']], 0)
    ca = cut_audio(cut)
    i0 = int(round(t0 * SR)); W = int(0.5 * SR); n = min(len(cap), 20 * SR)
    def find(ref):                                          # lag of `ref` inside the capture around t0 (samples)
        a = max(0, i0 - W); seg = ref[a:a + n + 2 * W]
        if len(seg) < n or np.abs(seg).max() < 1e-5: return None
        m = 1 << int(math.ceil(math.log2(len(seg) + n)))
        c = np.fft.irfft(np.fft.rfft(seg.mean(1) if seg.ndim > 1 else seg, m) * np.conj(np.fft.rfft(cap[:n].mean(1), m)), m)
        k = int(np.argmax(c[:2 * W + (i0 - a) + 1])); return a + k - i0
    lag_v = find(ca); lag_s = find(stem[:, 0:2] + stem[:, 2:4])
    lag = lag_v if lag_v is not None else (lag_s or 0)
    s0 = max(0, i0 + lag); m_ = min(len(cap), len(ex) - s0)
    out = {'t0': round(t0, 3), 'seconds': round(m_ / SR, 2), 'voice_lag_ms': None if lag_v is None else round(lag_v / SR * 1000, 2),
           'stem_lag_ms': None if lag_s is None else round(lag_s / SR * 1000, 2), 'frame_ms': round(1000 / fps, 2),
           'live_lufs': round(float(D.loudness(cap[:m_])), 2), 'export_lufs': round(float(D.loudness(ex[s0:s0 + m_])), 2),
           'live_true_peak': round(float(D.true_peak_db(cap[:m_])), 2), 'live_sample_peak_db': round(float(20 * np.log10(np.abs(cap[:m_]).max() + 1e-12)), 2)}
    out['voice_vs_stem_ms'] = None if (lag_v is None or lag_s is None) else round((lag_s - lag_v) / SR * 1000, 2)
    # the same, window by window (0.5 s every 2 s): the stem must stay on the voice for the whole recording
    cur = np.asarray(man.get('voice_curve') or [], np.float64)
    vl = ca.mean(1)
    if len(cur): vl = vl * np.interp(np.arange(len(vl)) / SR, (np.arange(len(cur)) + 0.5) / man['curve_rate'], 10 ** (cur / 20)).astype(np.float32)
    st = (stem[:, 0:2] + stem[:, 2:4]).mean(1); cm = cap.mean(1); R = int(0.1 * SR); m = SR // 2
    def best(ref, c, base):
        seg = ref[max(0, base - R): base + R + m]
        if len(seg) < m + 2 * R or np.abs(c).max() < 1e-5: return None, 0.0
        k_ = 1 << int(math.ceil(math.log2(len(seg) + m)))
        x = np.fft.irfft(np.fft.rfft(seg, k_) * np.conj(np.fft.rfft(c, k_)), k_)[:2 * R + 1]
        e = np.sqrt(np.maximum(np.convolve(seg.astype(np.float64) ** 2, np.ones(m), 'valid')[:2 * R + 1], 1e-20)) * np.linalg.norm(c) + 1e-12
        k = int(np.argmax(x / e)); return base - R + k, float((x / e)[k])
    wins = []
    for w in range(0, max(0, len(cap) - m), 2 * SR):
        c = cm[w:w + m]; bv, cv = best(vl, c, i0 + w); bs, cs = best(st, c, i0 + w)
        if bv is None or bs is None: continue
        wins.append({'at': round(t0 + w / SR, 2), 'voice_ms': round((bv - i0 - w) / SR * 1000, 2), 'stem_ms': round((bs - i0 - w) / SR * 1000, 2),
                     'stem_corr': round(cs, 3), 'offset_ms': round((bs - bv) / SR * 1000, 2)})
    good = [w_ for w_ in wins if w_['stem_corr'] >= 0.3]                # the stem is clearly audible in that window
    out['windows'] = wins
    out['max_offset_ms'] = max((abs(w_['offset_ms']) for w_ in good), default=None)
    out['lufs_diff'] = round(out['live_lufs'] - out['export_lufs'], 2)
    out['aligned'] = out['voice_vs_stem_ms'] is not None and abs(out['voice_vs_stem_ms']) <= 1000 / fps and (out['max_offset_ms'] is None or out['max_offset_ms'] <= 1000 / fps)
    return out


def parity(cut, stem_dir, export_file, fps=30.0):
    """Live soundtrack vs the export's audio: loudness (BS.1770) of both, true peak of the live mix before the player's
    limiter, alignment of the stem inside the export (cross-correlation, must be within one frame) and the residual."""
    from . import voice as V, voice_dsp as D
    live, stem = live_mix(cut, stem_dir)
    ex = V.load_audio(export_file, mono=False)
    n = min(len(live), len(ex)); live, ex, stem = live[:n], ex[:n], stem[:n]
    seg = slice(0, min(n, 30 * SR))                        # alignment on the first 30 s (enough, and fast)
    max_lag = int(SR / fps) * 2
    lag_mix = _lag(ex[seg].mean(1), live[seg].mean(1), max_lag)
    st = (stem[seg, 0:2] + stem[seg, 2:4]).mean(1)
    lag_stem = _lag(ex[seg].mean(1), st, max_lag) if np.abs(st).max() > 1e-4 else 0
    res = ex - live
    rr = 10 * np.log10((res.astype(np.float64) ** 2).mean() + 1e-20) - 10 * np.log10((ex.astype(np.float64) ** 2).mean() + 1e-20)
    out = {'export_lufs': round(float(D.loudness(ex)), 2), 'live_lufs': round(float(D.loudness(live)), 2),
           'export_true_peak': round(float(D.true_peak_db(ex)), 2), 'live_true_peak': round(float(D.true_peak_db(live)), 2),
           'lag_mix_samples': lag_mix, 'lag_stem_samples': lag_stem, 'frame_samples': int(SR / fps),
           'residual_db': round(float(rr), 1), 'seconds': round(n / SR, 2)}
    out['lufs_diff'] = round(out['live_lufs'] - out['export_lufs'], 2)
    out['aligned'] = abs(lag_stem) <= SR / fps and abs(lag_mix) <= SR / fps
    return out


def main():
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cut', nargs='?'); ap.add_argument('plan', nargs='?'); ap.add_argument('out', nargs='?')
    ap.add_argument('--chunk', type=float, default=10.0); ap.add_argument('--serve', action='store_true')
    ap.add_argument('--bank'); ap.add_argument('--sounds', default='[]')
    ap.add_argument('--parity', metavar='EXPORT', help='compare the stem in <out> (with <cut>) to an exported file')
    ap.add_argument('--capture', help='with --parity: a recording of the editor output (WAV) to compare instead'); ap.add_argument('--t0', type=float, default=0.0)
    a = ap.parse_args()
    if a.serve: return serve()
    if a.parity:
        r = capture_parity(a.cut, a.out or a.plan, a.parity, a.capture, a.t0) if a.capture else parity(a.cut, a.out or a.plan, a.parity); _log(json.dumps(r)); emit('result', ok=bool(r['aligned']), **r); return
    if a.bank:
        r = bank(a.bank, json.loads(a.sounds)); emit('result', ok=True, made=r['made'], sounds=len(r['index'])); return
    if not (a.cut and a.plan and a.out): ap.error('cut, plan and out are required')
    t = time.perf_counter(); man = build(a.cut, a.plan, a.out, a.chunk)
    _log(f"soundtrack: {man['duration']:.1f}s, {len(man['chunks'])} chunks, mix {man['lufs']} LUFS / {man['true_peak']} dBTP, "
         f"voice {man['voice_gain_db']} dB  ({time.perf_counter() - t:.2f}s: {man['timings']})")
    emit('result', ok=True, out=str(a.out), seconds=round(time.perf_counter() - t, 3), lufs=man['lufs'], true_peak=man['true_peak'])


if __name__ == '__main__':
    run_cli(main)
