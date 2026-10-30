"""Cut a video down to the kept segments, with voice processing v2 (studio.voice).

usage: python -m studio.cut <video> <edl.json> <out.mp4> [--no-audio-fx] [--audio '{"denoise":0.8}'] [--json]

edl.json: {"segments": [{"start": 0.0, "end": 6.8}, ...], "fps": 30, "audio": "voice" | "none"}
  per segment (optional): gap_before (s of empty edit time before the piece: black picture and silence, left by a lift
  or a plain trim in the editor), audio_offset, gain_db, mute_audio, j_cut (s: its sound starts that much before its picture),
  l_cut (s: its sound runs on that much under the next picture). Joins are equal-power crossfades centred on the
  audio edit point, plan.audio.crossfade_ms long (default 20).
Voice settings: --audio JSON, else the "audio" dict of plan.json next to the edl, else the defaults.
Writes next to the output:
  <out>.timeline.json   segment map + cut points in output time
  <out>.voice.flac      the raw (unprocessed) cut voice, so the master can re-process it with other settings
  <out>.voice.json      the settings the cut's audio was processed with
The video is encoded while the audio is processed (in parallel), then both are muxed.
"""
import argparse, json, math, subprocess, sys, threading, time
from pathlib import Path

import numpy as np

from .common import emit, json_cli, load_json, log, probe, run, save_json, source_filters

FADE = 0.025  # seconds of audio fade at each join in the legacy ffmpeg graph (audio_graph)
XFADE_MS = 20.0  # default crossfade at each join (cut_audio)
SEG_AUDIO_KEYS = ('audio_offset', 'gain_db', 'mute_audio', 'j_cut', 'l_cut')


def frame_of(t, fps):
    """whole frame of a time, rounding half up (the editor's Math.round: both lay the edit out on the same frames)"""
    return int(math.floor(t * fps + 0.5))


def edl_segments(edl, dur):
    """The kept pieces in EDIT order (the editor can move pieces: the order of edl.json is the order of the cut),
    clamped to the source, empty ones dropped (a dropped piece's gap goes to the next piece)."""
    out, carry = [], 0.0
    for s in edl['segments']:
        gap = carry + max(0.0, float(s.get('gap_before', 0) or 0))
        seg = {'start': max(0.0, float(s['start'])), 'end': min(dur, float(s['end'])), **{k: s[k] for k in SEG_AUDIO_KEYS if k in s}}
        if seg['end'] <= seg['start']: carry = gap; continue
        if gap > 0: seg['gap_before'] = gap
        out.append(seg); carry = 0.0
    return out


def build_timeline(segs, fps):
    """Segment map in output time. Everything is snapped to whole frames of the CFR stream, so video and audio match
    exactly. A piece's `gap_before` is empty edit time (whole frames) before it: its out_start comes that much later."""
    out, t = [], 0
    for s in segs:
        k = frame_of(s['start'], fps); n = max(1, frame_of(s['end'], fps) - k)
        g = max(0, frame_of(float(s.get('gap_before', 0) or 0), fps)); t += g
        out.append({'src_start': round(k / fps, 4), 'src_end': round((k + n) / fps, 4), 'gap_before': round(g / fps, 4),
                    'out_start': round(t / fps, 4), 'out_end': round((t + n) / fps, 4), 'frames': [k, k + n],
                    # voice unlinked from the picture: +offset = the voice plays later; per-piece gain / mute
                    'audio_offset': float(s.get('audio_offset', 0) or 0), 'gain_db': float(s.get('gain_db', 0) or 0),
                    'mute_audio': bool(s.get('mute_audio', False)),
                    # split edit: J = this piece's sound starts early, L = it runs on under the next picture
                    'j_cut': max(0.0, float(s.get('j_cut', 0) or 0)), 'l_cut': max(0.0, float(s.get('l_cut', 0) or 0))})
        t += n
    t /= fps
    return {'fps': fps, 'duration': round(t, 4), 'segments': out, 'cuts': [s['out_start'] for s in out[1:]]}


def gaps_of(tl):
    """[(out_start, frames)] of the empty stretches of the edit (black picture, silence)"""
    fps = float(tl.get('fps') or 30); out = []
    for s in tl['segments']:
        g = frame_of(float(s.get('gap_before', 0) or 0), fps)
        if g > 0: out.append((round(float(s['out_start']) - g / fps, 4), g))
    return out


def src_to_out(timeline, t):
    """Source time -> output time, or None if that moment was cut away."""
    for s in timeline['segments']:
        if s['src_start'] <= t < s['src_end']: return s['out_start'] + (t - s['src_start'])
    return None


def audio_graph(tl, src_has_audio=True):
    parts, labels = [], []
    for i, s in enumerate(tl['segments']):
        d = s['src_end'] - s['src_start']; off = s.get('audio_offset', 0) or 0
        a0, a1 = s['src_start'] - off, s['src_end'] - off               # source audio heard under this piece of picture
        lead = max(0.0, -a0)                                               # offset reaching before the file start: silence
        gain = '' if not s.get('gain_db') and not s.get('mute_audio') else f",volume={0 if s.get('mute_audio') else 10 ** (s['gain_db'] / 20):.5f}"
        parts.append(f"[0:a]atrim={max(0.0, a0):.4f}:{max(0.0, a1):.4f},asetpts=PTS-STARTPTS"
                     + (f",adelay={int(lead * 1000)}:all=1" if lead > 0 else '') + f",apad,atrim=0:{d:.4f}{gain},"
                     f"afade=t=in:d={FADE},afade=t=out:st={max(0, d - FADE):.4f}:d={FADE}[a{i}]")
        labels.append(f'[a{i}]')
    return ';'.join(parts) + ';' + ''.join(labels) + f'concat=n={len(labels)}:v=0:a=1[acat]'


def _select_runs(frames):
    """select expression keeping source-ordered frame ranges (touching ones joined; a balanced sum: ffmpeg cannot
    parse a flat chain of ~150 terms - "Cannot allocate memory" - a tree is fine)"""
    runs = []
    for a, b in frames:
        if runs and a <= runs[-1][1]: runs[-1][1] = max(runs[-1][1], b)
        else: runs.append([a, b])
    terms = [f"between(n,{a},{b - 1})" for a, b in runs]
    while len(terms) > 1: terms = [f'({terms[i]}+{terms[i + 1]})' if i + 1 < len(terms) else terms[i] for i in range(0, len(terms), 2)]
    return terms[0]


def _gap_graph(tl, fps, head):
    """Pieces with gaps between them: each block of touching pieces is one select (source order) or its pieces' trims,
    each gap is black frames (the first frame of the stream, filled black, looped) - concatenated in edit order."""
    items, blocks = [], []
    for s in tl['segments']:
        g = frame_of(float(s.get('gap_before', 0) or 0), fps)
        if g > 0 or not blocks: blocks.append({'gap': g, 'frames': []})
        blocks[-1]['frames'].append(list(s['frames']))
    for b in blocks:
        if b['gap'] > 0:
            items.append(f"trim=start_frame=0:end_frame=1,setpts=PTS-STARTPTS,loop=loop={b['gap'] - 1}:size=1:start=0,"
                         f"setpts=N/({fps:g}*TB),drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill")
        fr = b['frames']
        if all(fr[i][1] <= fr[i + 1][0] for i in range(len(fr) - 1)):
            items.append(f"select='{_select_runs(fr)}',setpts=N/({fps:g}*TB)")
        else:
            joined = []
            for a, c in fr:
                if joined and a == joined[-1][1]: joined[-1][1] = c
                else: joined.append([a, c])
            items += [f"trim=start_frame={a}:end_frame={c},setpts=PTS-STARTPTS" for a, c in joined]
    n = len(items); split = f"{head},format=yuv420p,split={n}" + ''.join(f'[s{i}]' for i in range(n))
    parts = [f"[s{i}]{x}[v{i}]" for i, x in enumerate(items)]
    return ';'.join([split] + parts) + ';' + ''.join(f'[v{i}]' for i in range(n)) + f'concat=n={n}:v=1:a=0,format=yuv420p[vout]'


def video_graph(tl, fps, pre=''):
    """Make the stream CFR and keep the pieces. In source order: one select pass, no buffering. Reordered or repeated
    pieces (moved in the editor): trim each piece and concatenate. Gaps (gap_before): black frames between the blocks.
    `pre`: source clean-up filters (common.source_filters: deinterlace, square pixels, HDR to SDR, even size) applied
    before the frame-rate conversion."""
    frames = [s['frames'] for s in tl['segments']]
    head = f"[0:v]{pre + ',' if pre else ''}fps={fps:g}:start_time=0"
    if any(frame_of(float(s.get('gap_before', 0) or 0), fps) > 0 for s in tl['segments']):
        return _gap_graph(tl, fps, head)
    if all(frames[i][1] <= frames[i + 1][0] for i in range(len(frames) - 1)):
        # back-to-back pieces (a whole video split at its suggested cut lines: hundreds of them on a long talk) are one
        # range for the picture
        runs = []
        for a, b in frames:
            if runs and a <= runs[-1][1]: runs[-1][1] = max(runs[-1][1], b)
            else: runs.append([a, b])
        # a balanced sum: ffmpeg cannot parse a flat chain of ~150 terms ("Cannot allocate memory"), a tree is fine
        terms = [f"between(n,{a},{b - 1})" for a, b in runs]
        while len(terms) > 1: terms = [f'({terms[i]}+{terms[i + 1]})' if i + 1 < len(terms) else terms[i] for i in range(0, len(terms), 2)]
        return f"{head},select='{terms[0]}',setpts=N/({fps:g}*TB),format=yuv420p[vout]"
    joined = []                                   # moved pieces: neighbours that still follow each other stay one trim
    for a, b in frames:
        if joined and a == joined[-1][1]: joined[-1][1] = b
        else: joined.append([a, b])
    frames = joined
    n = len(frames); split = f"{head},format=yuv420p,split={n}" + ''.join(f'[s{i}]' for i in range(n))
    parts = [f"[s{i}]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS[v{i}]" for i, (a, b) in enumerate(frames)]
    return ';'.join([split] + parts) + ';' + ''.join(f'[v{i}]' for i in range(n)) + f'concat=n={n}:v=1:a=0[vout]'


def cut_audio(video, tl, mono=True, xfade_ms=XFADE_MS):
    """The kept segments' audio as float32 at 48 kHz: equal-power crossfades centred on every audio edit point
    (no dip to silence, no click), J/L split edits, per-piece offset / gain / mute (studio.audio_fx.join_pieces)."""
    from .audio_fx import join_pieces
    from .voice import load_audio
    src = load_audio(video, mono=mono)
    return join_pieces(src, tl['segments'], tl['duration'], xfade_ms)


def cut_audio_graph(video, tl, mono=True):
    """Legacy: the kept segments' audio joined with short fades through an ffmpeg graph."""
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(video), '-filter_complex', audio_graph(tl) + ';[acat]aresample=48000[o]',
                        '-map', '[o]', '-ac', '1' if mono else '2', '-f', 'f32le', '-'], capture_output=True)
    if r.returncode: raise RuntimeError('audio cut failed: ' + r.stderr.decode(errors='ignore')[-800:])
    x = np.frombuffer(r.stdout, np.float32).copy()
    n = int(round(tl['duration'] * 48000))
    x = x[:n] if len(x) >= n else np.pad(x, (0, n - len(x)))
    return x if mono else x.reshape(-1, 2)


def crossfade_ms(edl_path, cli_json=None):
    """plan.audio.crossfade_ms (or --audio JSON), default XFADE_MS; clamped to 2..200 ms."""
    try: v = float((voice_settings(edl_path, cli_json) or {}).get('crossfade_ms', XFADE_MS))
    except (TypeError, ValueError): v = XFADE_MS
    return min(200.0, max(2.0, v))


def voice_settings(edl_path, cli_json=None):
    if cli_json: return json.loads(cli_json)
    plan = load_json(Path(edl_path).parent / 'plan.json', {}) or {}
    return plan.get('audio') if isinstance(plan, dict) and isinstance(plan.get('audio'), dict) else {}


def voiceover_background(path, w, h):
    """A calm dark backdrop for audio-only projects: vertical gradient with a soft warm glow (PNG, made once per cut)."""
    from PIL import Image
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]; x = np.linspace(-1, 1, w, dtype=np.float32)[None, :]
    top, bottom = np.array([28, 31, 40], np.float32), np.array([11, 12, 16], np.float32)
    base = top + (bottom - top) * y[..., None]
    glow = np.exp(-((x * 0.9) ** 2 + ((y - 0.38) * 2.2) ** 2) * 2.2)[..., None] * np.array([38, 30, 6], np.float32)
    img = np.clip(base + glow, 0, 255).astype(np.uint8)
    Image.fromarray(img).save(path)
    return path


# ---------- the editor's playback copy ----------
# The master cut is near lossless (CRF 10: ~30 Mbps for 1080x1920) with a keyframe every few seconds: a player on a
# remote link stalls on it and every seek downloads seconds of picture before it can show a frame. The editor plays
# this copy instead: 720 on the short side (the player is smaller than that on screen), at most 1.6 Mbps (a home link
# measured 4-12 Mbps to the team VPS), a keyframe every half second (a seek needs ~100 KB), faststart. Exports, stills
# and renders always read the master.
PLAY_SHORT = 720
PLAY_SCALE = f"scale='if(gt(iw,ih),-2,min({PLAY_SHORT},iw))':'if(gt(iw,ih),min({PLAY_SHORT},ih),-2)'"

def play_copy_path(cut):
    cut = Path(cut)
    return cut.with_name(cut.stem + '.light.mp4')


def play_video_args(fps):
    g = max(1, int(round(fps / 2)))
    return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-maxrate', '1600k', '-bufsize', '1600k', '-pix_fmt', 'yuv420p',
            '-profile:v', 'high', '-g', str(g), '-keyint_min', str(g), '-sc_threshold', '0', '-r', f'{fps:g}',
            '-movflags', '+faststart']


def make_play_copy(cut):
    """The playback copy of a finished cut (projects cut before the copy existed, voice-overs)."""
    cut = Path(cut); out = play_copy_path(cut); tmp = out.with_name(out.stem + '.tmp.mp4')
    fps = probe(str(cut)).get('fps') or 30.0
    fps = min(round(float(fps), 3), 60.0)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-threads', '0', '-i', str(cut), '-map', '0:v:0', '-map', '0:a:0?', '-vf', PLAY_SCALE,
                    *play_video_args(fps), '-c:a', 'aac', '-b:a', '96k', str(tmp)], check=True)
    tmp.replace(out)
    return out


def main():
    json_cli()
    if len(sys.argv) > 2 and sys.argv[1] == '--play-copy':
        # python -m studio cut --play-copy <cut.mp4>: (re)make the editor's playback copy of a finished cut
        out = make_play_copy(sys.argv[2]); emit('result', ok=True, out=str(out)); return
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('edl'); ap.add_argument('out')
    ap.add_argument('--no-audio-fx', action='store_true', help='keep the original sound (only joins are faded)')
    ap.add_argument('--audio', help='voice settings JSON (keys of studio.voice.DEFAULTS)')
    a = ap.parse_args(); T0 = time.perf_counter()
    info = probe(a.video); edl = load_json(a.edl)
    fps = float(edl.get('fps') or min(round(info['fps'], 3), 30.0))
    tl = build_timeline(edl_segments(edl, info['dur']), fps)
    fx = info['has_audio'] and edl.get('audio', 'voice') != 'none' and not a.no_audio_fx
    out = Path(a.out); vtmp = out.with_name(out.stem + '.video.tmp.mp4')
    # the editor plays a light copy (PLAY_ARGS) made in the same pass; cut.mp4 stays the near-lossless master
    play = play_copy_path(out); ptmp = play.with_name(play.stem + '.video.tmp.mp4')

    # video: encoded in a background thread (ffmpeg does the work) while the audio is processed
    emit('stage', stage='cut', msg='encoding video')
    enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-r', f'{fps:g}', '-an', '-movflags', '+faststart',
           '-progress', 'pipe:1', '-nostats', str(vtmp)]
    bg = None
    if info.get('audio_only'):
        # a voice-over (MP3, WAV, M4A ...): the picture is a generated background the edit's effects sit on
        bg = out.with_name(out.stem + '.bg.png'); voiceover_background(bg, info['w'], info['h'])
        vcmd = ['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-framerate', f'{fps:g}', '-i', str(bg), '-t', f"{tl['duration']:.4f}",
                '-vf', 'format=yuv420p', *enc]
    else:
        vcmd = ['ffmpeg', '-v', 'error', '-y', '-threads', '0', '-i', a.video,
                '-filter_complex', video_graph(tl, fps, source_filters(info)) + f';[vout]split=2[vmaster][vp0];[vp0]{PLAY_SCALE}[vplay]',
                '-map', '[vplay]', *play_video_args(fps), '-an', str(ptmp), '-map', '[vmaster]', *enc]
    verr = {}; total = max(tl['duration'], 1e-3)
    def encode_video():
        """ffmpeg reports out_time as it goes: forwarded as cut progress (the slow part of a cut)"""
        try:
            pr = subprocess.Popen(vcmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True); last = -1
            for line in pr.stdout:
                if line.startswith('out_time_us='):
                    try: t = int(line.split('=')[1]) / 1e6
                    except ValueError: continue
                    pct = min(95, int(95 * t / total))
                    if pct > last: last = pct; emit('progress', stage='cut', done=pct, total=100, msg=f'encoding video {t:.0f}s / {total:.0f}s')
            err = pr.stderr.read()
            if pr.wait(): raise RuntimeError(f'ffmpeg failed: {err.strip()[-400:]}')
        except Exception as ex: verr['e'] = ex
    th = threading.Thread(target=encode_video); th.start()

    y = None; rep = {}
    if info['has_audio']:
        from . import voice as V
        emit('stage', stage='audio', msg='voice processing')
        x = cut_audio(a.video, tl, xfade_ms=crossfade_ms(a.edl, a.audio))
        if fx:
            s = V.settings(voice_settings(a.edl, a.audio))
            V.encode(x, out.with_suffix('.voice.flac'), 'flac', mono=True)              # raw stem for re-processing at master time
            lu0 = V.D.loudness(x) + V.STEREO_DB
            y = V.process(x, s, log=log, info=rep)
            save_json(out.with_suffix('.voice.json'), {'key': V.settings_key(s), 'settings': s, 'lufs': rep.get('lufs'),
                                                        'true_peak': rep.get('true_peak')})
            log(f'audio: {lu0:.1f} -> {rep.get("lufs", 0):.1f} LUFS, true peak {rep.get("true_peak", 0):.1f} dBTP  '
                f'({time.perf_counter() - T0:.1f}s)')
        else:
            y = x
            for p in (out.with_suffix('.voice.flac'), out.with_suffix('.voice.json')): p.unlink(missing_ok=True)
    th.join()
    if bg: bg.unlink(missing_ok=True)
    if 'e' in verr: raise verr['e']
    emit('progress', stage='cut', done=96, total=100, msg='muxing')
    if y is None:
        # no sound in the source (screen recording, GIF, muted clip): a silent track, so music, sound effects and the
        # master have an audio stream to work with and players show a normal video
        y = np.zeros(int(round(tl['duration'] * 48000)), np.float32)
        for p in (out.with_suffix('.voice.flac'), out.with_suffix('.voice.json')): p.unlink(missing_ok=True)
    if y is not None:
        from . import voice as V
        V.encode(y, out, 'aac', '256k', video=vtmp)
        vtmp.unlink(missing_ok=True)
        if ptmp.exists():
            V.encode(y, play, 'aac', '96k', video=ptmp)
            ptmp.unlink(missing_ok=True)
    else:
        vtmp.replace(out)
    ptmp.unlink(missing_ok=True)
    if not play.exists() or play.stat().st_mtime < out.stat().st_mtime:
        make_play_copy(out)   # a voice-over background (no copy in the pass): the copy from the finished cut
    save_json(out.with_suffix('.timeline.json'), tl)
    emit('progress', stage='cut', done=100, total=100, msg='cut done')
    log(f"done: {a.out}  ({tl['duration']:.2f}s, {len(tl['segments'])} segments)  total {time.perf_counter() - T0:.1f}s")
    emit('result', ok=True, out=str(out), timeline=str(out.with_suffix('.timeline.json')), duration=tl['duration'],
         lufs=rep.get('lufs'), true_peak=rep.get('true_peak'))


if __name__ == '__main__':
    from .common import run_cli
    run_cli(main)
