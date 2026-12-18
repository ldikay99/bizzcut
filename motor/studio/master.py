"""Final audio master for the whole mix (voice + sound effects + music): loud, clean, never over the ceiling.

    python -m studio.master <video> <out.mp4|.m4a|.wav|.mp3> [--target loud|social|reference|-10] [--ceiling -1]
                            [--sfx sfx.wav] [--music song.mp3] [--audio '{"denoise":0.8}'] [--bitrate 256k] [--json]

Chain
  voice   the cut's processed voice (studio.voice v2). If the plan's "audio" settings differ from the ones the cut
          was made with, the voice is re-processed from the cut's raw voice stem (<cut>.voice.flac), cached.
          A gentle expander keyed between noise floor and speech keeps pauses quiet.
  fx      optional voice looks over time ranges (audio.voice_fx), voice rider, room tone in holes (audio.room_tone)
  mix     voice + SFX bus (+ music: presence band carved, ducked under the voice - speech-keyed by default)
  glue    gentle 2:1 soft-knee compressor, threshold set from the voice level (1-2 dB, no pumping)
  level   integrated loudness (BS.1770) to the target, look-ahead TRUE-PEAK limiter (4x oversampled, numpy)
  encode  AAC/MP3/PCM; the decoded file's true peak is measured and, if the codec overshot, the limiter is
          tightened and the file re-encoded - so the delivered file never exceeds the ceiling.
Targets: -10 LUFS = loud social (default), -12 = balanced, -14 = platform reference / long-form YouTube.
"""
import argparse, json, re, shutil, subprocess, tempfile, time
from pathlib import Path

import numpy as np

from .common import run

PRESETS = {'loud': -10.0, 'social': -12.0, 'reference': -14.0}
HARD_MAX_TP = -0.5          # never above this after encoding, whatever the requested ceiling


def noise_and_speech(path_or_x):
    """(noise floor dBFS, speech level dBFS) from 50 ms RMS windows (file path or float samples at 48 kHz)."""
    if isinstance(path_or_x, np.ndarray):
        x = path_or_x.mean(1) if path_or_x.ndim > 1 else path_or_x; w = 2400
    else:
        pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path_or_x), '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True).stdout
        x = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768; w = 800
    if len(x) < 2 * w: return -60.0, -20.0
    n = len(x) // w; rms = np.sqrt((x[:n * w].reshape(n, w).astype(np.float64) ** 2).mean(1) + 1e-12)
    db = 20 * np.log10(rms)
    return float(np.percentile(db, 10)), float(np.percentile(db, 90))


def measure(path):
    """(integrated LUFS, true peak dBTP) of a file's decoded audio - numpy BS.1770 + 4x oversampled peak, which
    match ffmpeg's ebur128 within 0.05 dB and are several times faster."""
    from . import voice as V, voice_dsp as D
    x = V.load_audio(path, mono=False)
    return round(D.loudness(x), 2), round(D.true_peak_db(x), 2)


def integrated(path):
    """Integrated loudness (LUFS) and true peak (dBTP) via ffmpeg ebur128 (the reference measurement)."""
    err = subprocess.run(['ffmpeg', '-v', 'info', '-nostats', '-i', str(path), '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                         capture_output=True, text=True, errors='ignore').stderr
    summ = err[err.rfind('Summary:'):]
    i = re.search(r'I:\s*(-?[\d.]+) LUFS', summ); tp = re.search(r'Peak:\s*(-?[\d.]+) dBFS', summ)
    return (float(i.group(1)) if i else -70.0), (float(tp.group(1)) if tp else 0.0)


#: below this the "voice" is silence (a video with no sound, a music-only promo): the music leads instead
NO_VOICE_LUFS = -50.0
#: where the music sits before the master when there is no voice to sit under (the master then levels it to the target)
MUSIC_ALONE_LUFS = -16.0


def music_gain_db(voice_lufs, music_lufs, under_voice=9.0):
    """Gain (dB) that puts the arranged music `under_voice` LU under the voice; with no voice (silence measures
    -70 LUFS) it would sink 60 dB, so the music is set to MUSIC_ALONE_LUFS and leads the mix."""
    if voice_lufs is None or voice_lufs <= NO_VOICE_LUFS:
        return MUSIC_ALONE_LUFS - music_lufs
    return (voice_lufs - under_voice) - music_lufs


def mix_graph(has_sfx, has_music, gate_thr, music_db=-22.0, duck=4.0, carve=4.0, glue_thr_db=-20.0, sidechain=True, stems=False):
    """filter_complex for inputs [0]=voice, [1]=sfx, [2]=music -> [mix] (pre-level). sidechain=False: the music
    arrives already ducked (speech-keyed, audio_fx.duck_gain), no compressor on it."""
    key = has_music and sidechain
    # a silent voice (a video without sound, a GIF) measures -70 LUFS: keep the thresholds inside ffmpeg's ranges
    glue_thr_db = max(-60.0, glue_thr_db); gate_thr = min(1.0, max(0.0, gate_thr))
    p = [f'[0:a]aformat=sample_rates=48000:channel_layouts=stereo,'
         f'agate=threshold={gate_thr:.5f}:ratio=2:range=0.25:attack=8:release=250:knee=4'
         + (',asplit=2[voice][key]' if key else '[voice]')]
    ins = ['[voice]']
    if has_sfx: p.append('[1:a]aformat=sample_rates=48000:channel_layouts=stereo[fx]'); ins.append('[fx]')
    if has_music:
        mi = 2 if has_sfx else 1
        # music: make room for the voice (dip the 1-4 kHz presence band) so it can sit louder without masking words,
        # then duck it under the voice - `duck` = ratio (4 = felt under the voice, 8 = almost gone while talking)
        carve_f = f'equalizer=f=2500:t=q:w=1.3:g=-{carve:.1f},' if carve > 0 else ''
        p.append(f'[{mi}:a]aformat=sample_rates=48000:channel_layouts=stereo,{carve_f}volume={music_db}dB[mus]')
        if key: p.append(f'[mus][key]sidechaincompress=threshold=0.05:ratio={duck:.1f}:attack=30:release=400:knee=4[duck]'); ins.append('[duck]')
        else: ins.append('[mus]')
    # glue: soft knee, slow enough not to pump the music under the voice; the voice is already compressed upstream
    glue = f'threshold={glue_thr_db:.1f}dB:ratio=2:attack=20:release=250:knee=8:makeup=1'
    if not stems:
        p.append(''.join(ins) + f'amix=inputs={len(ins)}:normalize=0:duration=first,acompressor={glue}[mix]')
        return ';'.join(p)
    # stems (studio.soundtrack): the same mix, plus each part with exactly the glue gain the whole mix got (the
    # sidechain compressor is the same filter as acompressor, keyed on the mix) -> [mix] = [s_voice] + [s_fx] + [s_mus]
    names = [x.strip('[]') for x in ins]
    p += [f'[{n}]asplit=2[{n}_a][{n}_b]' for n in names]
    p.append(''.join(f'[{n}_a]' for n in names) + f'amix=inputs={len(ins)}:normalize=0:duration=first,'
             f'asplit={len(ins) + 1}[pre]' + ''.join(f'[k_{n}]' for n in names))
    p.append(f'[pre]acompressor={glue}[mix]')
    p += [f'[{n}_b][k_{n}]sidechaincompress={glue}[s_{n}]' for n in names]
    return ';'.join(p)


# ---------- voice stem (v2) ----------
def voice_for(voice_src, audio, tmp, log=print):
    """Path of the voice to master: the cut's audio when it already matches `audio`, otherwise the raw voice stem
    re-processed with `audio` (cached in the cut's work folder). None-safe for old cuts without a stem."""
    from . import voice as V
    src = Path(voice_src); stem = src.with_suffix('.voice.flac'); meta = src.with_suffix('.voice.json')
    s = V.settings(audio); key = V.settings_key(s)
    if audio is None: return str(voice_src), None                                  # no plan settings: trust the cut
    if not stem.exists():
        if audio: log('  master: no raw voice stem next to the cut (made by an older cut) - using its audio as is')
        return str(voice_src), None
    done = json.loads(meta.read_text(encoding='utf-8')) if meta.exists() else {}
    if done.get('key') == key: return str(voice_src), s                            # the cut already has exactly this voice
    from .common import workdir
    st = stem.stat(); cache = workdir(voice_src) / f'voice_{key}_{st.st_size:x}{int(st.st_mtime):x}.flac'
    if not cache.exists():
        x = V.load_audio(stem); y = V.process(x, s, log=log)
        V.encode(y, cache, 'flac', mono=True)
        log(f'  master: voice re-processed with the plan settings (cached {cache.name})')
    else:
        log(f'  master: voice v2 ({s["voice_preset"]}, denoise {s["denoise"]:.2f}) from cache')
    return str(cache), s


# ---------- encode with a verified true peak ----------
def encode_verified(x, out, ceiling=-1.0, codec=None, bitrate='256k', video=None, log=print, margin=0.3, tries=4, peak_db=None):
    """Encode float stereo audio, then measure the DECODED file's true peak; if the codec pushed it over
    `ceiling` (AAC/MP3 overshoot), re-limit lower and re-encode. Returns (LUFS, true peak) of the delivered file.
    peak_db: the known true peak of x (skips the first oversampled scan when it is already under the limit)."""
    from . import voice as V, voice_dsp as D
    codec = codec or V.codec_for(out); ceiling = min(ceiling, HARD_MAX_TP)
    lim = ceiling - (margin if codec in ('aac', 'mp3') else 0.05); env = None
    for attempt in range(tries):
        if peak_db is not None and peak_db <= lim + 0.01 and attempt == 0: y = x
        else:
            env = D.tp_env(x) if env is None else env
            y = D.limiter(x, lim, lookahead_ms=4.0, release_db_s=40.0, env=env) if 20 * np.log10(env.max() + 1e-12) > lim else x
        V.encode(y, out, codec, bitrate, video=video)
        lufs, peak = measure(out)
        if peak <= ceiling: return lufs, peak
        log(f'  encode: decoded true peak {peak:.2f} dBTP > {ceiling} after {codec} - limiting {peak - ceiling + 0.1:.2f} dB lower')
        lim -= peak - ceiling + 0.1
    y = x * 10 ** ((ceiling - peak - 0.2) / 20)                                       # last resort: plain gain, always safe
    V.encode(y, out, codec, bitrate, video=video)
    return measure(out)


def ride_voice(x, sr=48000, strength=0.7, max_boost=9.0, max_cut=6.0, log=print):
    """Voice rider (an engineer riding the fader): even out loud and soft passages so every word sits at the same
    level. Measures loudness on 300 ms windows every 20 ms, finds speech (well above the room noise), moves each
    speech frame toward the speech median (boost <= max_boost, cut <= max_cut, scaled by strength), holds the gain
    through short pauses, never lifts silence, and smooths the gain curve (zero-lag) so nothing pumps."""
    if strength <= 0: return x
    mono = x.mean(1) if x.ndim == 2 else x
    hop, win = int(sr * 0.02), int(sr * 0.3)
    c = np.cumsum(np.concatenate([np.zeros(win // 2 + 1), mono.astype(np.float64) ** 2, np.zeros(win // 2)]))
    p = np.maximum((c[win:] - c[:-win])[:len(mono)][::hop] / win, 0)          # 300 ms mean power every 20 ms
    lev = 10 * np.log10(p + 1e-12)
    speech = lev > max(np.median(lev) - 12, -55)                             # relative to the typical speech level
    if speech.sum() < 10: return x
    target = np.median(lev[speech])
    g = np.where(speech, np.clip(target - lev, -max_cut, max_boost) * strength, np.nan)
    idx = np.arange(len(g)); ok = ~np.isnan(g)
    g = np.interp(idx, idx[ok], g[ok])                                      # hold through pauses ...
    gap = np.convolve((~speech).astype(float), np.ones(25), 'same') >= 24.5   # ... but relax to 0 dB in long silences
    g[gap] = 0.0
    a = 1 - np.exp(-1 / 10)                                                  # ~200 ms smoothing, run both ways (no lag)
    for rng in (range(1, len(g)), range(len(g) - 2, -1, -1)):
        prev = g[0] if rng.start == 1 else g[-1]
        for i in rng: prev = g[i] = prev + a * (g[i] - prev)
    gain = 10 ** (np.interp(np.arange(len(mono)) / hop, idx, g) / 20)
    before = np.percentile(lev[speech], 90) - np.percentile(lev[speech], 10)
    out = x * (gain[:, None] if x.ndim == 2 else gain)
    log(f'  voice rider: speech spread {before:.1f} dB before, gain {g.min():+.1f}..{g.max():+.1f} dB (strength {strength})')
    return out.astype(np.float32)


def _off(v):
    return v is False or str(v).strip().lower() in ('off', 'false', 'no', 'none')


def duck_settings(music_opts=None, duck=4.0):
    """Music ducking options (plan.music): duck_mode "speech" (default: keyed on speech activity, look-ahead attack,
    hold, release) or "compressor" (sidechain compressor, ratio = duck); duck_db default 1.5 x duck (6 dB)."""
    o = dict(music_opts or {})
    return {'mode': str(o.get('duck_mode', 'speech')).lower(), 'depth': float(o.get('duck_db', 1.5 * float(duck))),
            'attack': float(o.get('duck_attack', 120)), 'release': float(o.get('duck_release', 500)), 'hold': float(o.get('duck_hold', 300))}


def bed_gain(db):
    """Linear gain of a bed volume in dB (-inf or below -90 dB = silent)."""
    db = float(db)
    return 0.0 if db != db or db <= -90 else 10 ** (db / 20)


def voice_stage(voice_src, audio, tmp, log=print):
    """(stereo float voice [N, 2], path of a file holding it) after the plan's voice settings: the v2 voice for
    `audio`, voice looks over time ranges, the voice rider and room tone. Shared by master() and studio.soundtrack."""
    from . import voice as V, audio_fx as AF
    vpath, _ = voice_for(voice_src, audio, tmp, log)
    vx = V.load_audio(vpath, mono=False); a_ = audio or {}; changed = False
    if a_.get('voice_fx'):                              # looks over time ranges
        vx = AF.voice_fx(vx, a_['voice_fx'], log=log); changed = True
    strength = float(a_.get('rider', 0.7))
    if strength > 0:                                # even out soft and loud passages
        vx = ride_voice(vx, strength=strength, log=log); changed = True
    rt = a_.get('room_tone', 'auto')
    if not _off(rt):                                # no dead holes at cuts / silences
        inf = {}; vx = AF.room_tone(vx, 0.0 if str(rt).lower() == 'auto' else float(rt), info=inf); changed = True
        if inf: log(f"  room tone: floor {inf['room_floor_db']:.0f} dBFS, filled {inf['room_filled_pct']:.0f}% of the time")
    if changed: vpath = str(tmp / 'voice_fx.wav'); V.save_wav(vpath, vx)
    return vx, vpath


def master(voice_src, out_audio, sfx=None, music=None, target=-10.0, ceiling=-1.0, music_db=-22.0, duck=4.0, carve=4.0,
           log=print, audio=None, bitrate='256k', keep_wav=None, video=None, music_opts=None, voice_db=0.0):
    """Write the mastered stereo mix to out_audio (.m4a/.mp4 AAC, .wav PCM, .mp3). Returns (LUFS, true peak) of the
    delivered (encoded) file. audio: the plan's "audio" settings (voice v2 + voice_fx, rider, room_tone). keep_wav: also
    keep the float master (for exports in other formats without a second lossy generation). video: mux with this
    file's video (copied). music_opts: plan.music ducking keys (see duck_settings). voice_db: Voice bed gain (dB,
    -inf = muted); levels, gate and ducking are still measured on the voice itself."""
    from . import voice as V, voice_dsp as D, audio_fx as AF
    t0 = time.perf_counter(); tmp = Path(tempfile.mkdtemp(prefix='rs_master_'))
    try:
        vx, vpath = voice_stage(voice_src, audio, tmp, log)
        nf, sp = noise_and_speech(vx); vlufs = D.loudness(vx)
        if voice_db:                                                                # Voice bed volume / mute (plan.tracks.voice)
            vpath = str(tmp / 'voice_bed.wav'); V.save_wav(vpath, vx * np.float32(bed_gain(voice_db)))
        dk = duck_settings(music_opts, duck); speech_duck = bool(music) and dk['mode'] != 'compressor'
        if speech_duck:                                                             # pre-duck the music on the speech
            mx = V.load_audio(music, mono=False)
            if len(mx): mx = np.tile(mx, (len(vx) // len(mx) + 1, 1))[:len(vx)]
            inf = {}; g = AF.duck_gain(vx, len(mx), dk['depth'], dk['attack'], dk['release'], dk['hold'], info=inf)
            music = tmp / 'music_ducked.wav'; V.save_wav(music, mx * g[:, None]); del mx
            log(f"  music ducking: speech-keyed {dk['depth']:.1f} dB (attack {dk['attack']:.0f} / hold {dk['hold']:.0f} / "
                f"release {dk['release']:.0f} ms), speech {inf.get('speech_pct', 0):.0f}% of the time")
        del vx
        gate_db = min(sp - 12, max(nf + 6, -60))                                     # between room noise and speech
        ins = ['-i', vpath] + (['-i', str(sfx)] if sfx else []) + (['-stream_loop', '-1', '-i', str(music)] if music else [])
        pre = tmp / 'pre.wav'
        run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex',
             mix_graph(bool(sfx), bool(music), 10 ** (gate_db / 20), music_db, duck, carve, glue_thr_db=vlufs - 4, sidechain=not speech_duck),
             '-map', '[mix]', '-c:a', 'pcm_f32le', str(pre)])
        x = V.load_audio(pre, mono=False); lufs0 = D.loudness(x)
        ceiling = min(float(ceiling), HARD_MAX_TP)
        info = {}; y = V.level(x, target, ceiling - 0.3, info=info, two_stage=True)
        if keep_wav: V.save_wav(keep_wav, y)
        lufs, peak = encode_verified(y, out_audio, ceiling, bitrate=bitrate, video=video, log=log, peak_db=info.get('true_peak'))
        lim = info.get('limiter', {})
        log(f'  master: noise floor {nf:.0f} dBFS, gate {gate_db:.0f} dBFS, mix {lufs0:.1f} -> {lufs:.1f} LUFS, true peak {peak:.1f} dBTP '
            f'(target {target}, ceiling {ceiling}; limiter slow {lim.get("slow_max_db", 0):.1f} + fast {lim.get("fast_max_db", 0):.1f} dB max, '
            f'active {lim.get("gr_pct", 0):.0f}% of the time)  '
            f'{time.perf_counter() - t0:.1f}s')
        return lufs, peak
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ---------- exports (docs/CONTRACT.md section 5) ----------
EXPORT_AUDIO = {   # preset -> (codec, bitrate, loudness or None = keep the master's)
    'reels-1080': ('aac', '256k', -10.0), 'reels-4k': ('aac', '256k', -10.0),
    'youtube-1080': ('aac', '256k', None), 'youtube-4k': ('aac', '256k', None), 'square-1080': ('aac', '256k', -10.0),
    'web-small': ('aac', '128k', None), 'master-prores': ('pcm', None, None),
    'audio-wav': ('pcm', None, None), 'audio-mp3': ('mp3', '320k', None),
}


def export_audio(src, out, preset=None, codec=None, bitrate=None, loudness=None, ceiling=-1.0, video=None, log=print):
    """Final audio for an export: decode `src` (the float master WAV kept by master(), or any rendered file), re-level
    only if a different loudness is asked, and encode as AAC / MP3 / PCM WAV with the true peak verified after
    encoding. With `video`, the result is muxed with that file's video stream (copied). Returns (LUFS, true peak)."""
    from . import voice as V, voice_dsp as D
    pc, pb, pl = EXPORT_AUDIO.get(preset, (None, None, None))
    codec = codec or pc or V.codec_for(out); bitrate = bitrate or pb or '256k'
    loudness = loudness if loudness is not None else pl
    x = V.load_audio(src, mono=False)
    if loudness is not None and abs(D.loudness(x) - loudness) > 0.2:
        x = V.level(x, float(loudness), min(ceiling, HARD_MAX_TP) - 0.3, two_stage=True)
    return encode_verified(x, out, ceiling, codec, bitrate, video=video, log=log)


def main():
    from .common import emit, json_cli, log
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('out')
    ap.add_argument('--target', default='loud', help='LUFS number or preset: loud (-10), social (-12), reference (-14)')
    ap.add_argument('--ceiling', type=float, default=-1.0); ap.add_argument('--sfx'); ap.add_argument('--music')
    ap.add_argument('--music-db', type=float, default=-22.0); ap.add_argument('--bitrate', default='256k')
    ap.add_argument('--audio', help='voice settings JSON (plan "audio" keys) or a plan.json path')
    a = ap.parse_args(); target = PRESETS.get(a.target, None) or float(a.target)
    audio = None
    if a.audio: audio = json.loads(Path(a.audio).read_text(encoding='utf-8')).get('audio', {}) if a.audio.endswith('.json') else json.loads(a.audio)
    has_v = 'video' in run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', a.video]).stdout
    mux = has_v and Path(a.out).suffix.lower() in ('.mp4', '.mov', '.mkv')
    lufs, peak = master(a.video, a.out, a.sfx, a.music, target, a.ceiling, a.music_db, log=log, audio=audio, bitrate=a.bitrate,
                        video=a.video if mux else None)
    log(f'wrote {a.out}  ({lufs:.1f} LUFS, true peak {peak:.1f} dBTP)')
    emit('result', ok=True, out=a.out, lufs=lufs, true_peak=peak)


if __name__ == '__main__':
    from .common import run_cli
    run_cli(main)
