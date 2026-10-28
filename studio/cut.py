"""Cut a video down to the kept segments, with voice processing v2 (studio.voice).

usage: python -m studio.cut <video> <edl.json> <out.mp4> [--no-audio-fx] [--audio '{"denoise":0.8}'] [--json]

edl.json: {"segments": [{"start": 0.0, "end": 6.8}, ...], "fps": 30, "audio": "voice" | "none"}
Voice settings: --audio JSON, else the "audio" dict of plan.json next to the edl, else the defaults.
Writes next to the output:
  <out>.timeline.json   segment map + cut points in output time
  <out>.voice.flac      the raw (unprocessed) cut voice, so the master can re-process it with other settings
  <out>.voice.json      the settings the cut's audio was processed with
The video is encoded while the audio is processed (in parallel), then both are muxed.
"""
import argparse, json, subprocess, threading, time
from pathlib import Path

import numpy as np

from .common import emit, json_cli, load_json, log, probe, run, save_json

FADE = 0.025  # seconds of audio fade at each join, kills clicks


def build_timeline(segs, fps):
    """Segment map in output time. Everything is snapped to whole frames of the CFR stream, so video and audio match exactly."""
    out, t = [], 0
    for s in segs:
        k = round(s['start'] * fps); n = max(1, round(s['end'] * fps) - k)
        out.append({'src_start': round(k / fps, 4), 'src_end': round((k + n) / fps, 4),
                    'out_start': round(t / fps, 4), 'out_end': round((t + n) / fps, 4), 'frames': [k, k + n]})
        t += n
    t /= fps
    return {'fps': fps, 'duration': round(t, 4), 'segments': out, 'cuts': [s['out_start'] for s in out[1:]]}


def src_to_out(timeline, t):
    """Source time -> output time, or None if that moment was cut away."""
    for s in timeline['segments']:
        if s['src_start'] <= t < s['src_end']: return s['out_start'] + (t - s['src_start'])
    return None


def audio_graph(tl, src_has_audio=True):
    parts, labels = [], []
    for i, s in enumerate(tl['segments']):
        d = s['src_end'] - s['src_start']
        parts.append(f"[0:a]atrim={s['src_start']}:{s['src_end']},asetpts=PTS-STARTPTS,"
                     f"afade=t=in:d={FADE},afade=t=out:st={max(0, d - FADE):.4f}:d={FADE}[a{i}]")
        labels.append(f'[a{i}]')
    return ';'.join(parts) + ';' + ''.join(labels) + f'concat=n={len(labels)}:v=0:a=1[acat]'


def video_graph(tl, fps):
    """One pass, no buffering: make the stream CFR, keep frame ranges with select, renumber timestamps."""
    keep = '+'.join(f"between(n,{a},{b - 1})" for a, b in (s['frames'] for s in tl['segments']))
    return f"[0:v]fps={fps:g},select='{keep}',setpts=N/({fps:g}*TB),format=yuv420p[vout]"


def cut_audio(video, tl, mono=True):
    """The kept segments' audio, joined with short fades, as float32 at 48 kHz."""
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(video), '-filter_complex', audio_graph(tl) + ';[acat]aresample=48000[o]',
                        '-map', '[o]', '-ac', '1' if mono else '2', '-f', 'f32le', '-'], capture_output=True)
    if r.returncode: raise RuntimeError('audio cut failed: ' + r.stderr.decode(errors='ignore')[-800:])
    x = np.frombuffer(r.stdout, np.float32).copy()
    n = int(round(tl['duration'] * 48000))
    x = x[:n] if len(x) >= n else np.pad(x, (0, n - len(x)))
    return x if mono else x.reshape(-1, 2)


def voice_settings(edl_path, cli_json=None):
    if cli_json: return json.loads(cli_json)
    plan = load_json(Path(edl_path).parent / 'plan.json', {}) or {}
    return plan.get('audio') if isinstance(plan, dict) and isinstance(plan.get('audio'), dict) else {}


def main():
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('edl'); ap.add_argument('out')
    ap.add_argument('--no-audio-fx', action='store_true', help='keep the original sound (only joins are faded)')
    ap.add_argument('--audio', help='voice settings JSON (keys of studio.voice.DEFAULTS)')
    a = ap.parse_args(); T0 = time.perf_counter()
    info = probe(a.video); edl = load_json(a.edl)
    fps = float(edl.get('fps') or min(round(info['fps'], 3), 30.0))
    segs = sorted(({'start': max(0.0, float(s['start'])), 'end': min(info['dur'], float(s['end']))} for s in edl['segments']), key=lambda s: s['start'])
    tl = build_timeline([s for s in segs if s['end'] > s['start']], fps)
    fx = info['has_audio'] and edl.get('audio', 'voice') != 'none' and not a.no_audio_fx
    out = Path(a.out); vtmp = out.with_name(out.stem + '.video.tmp.mp4')

    # video: encoded in a background thread (ffmpeg does the work) while the audio is processed
    emit('stage', stage='cut', msg='encoding video')
    vcmd = ['ffmpeg', '-v', 'error', '-y', '-threads', '0', '-i', a.video, '-filter_complex', video_graph(tl, fps), '-map', '[vout]',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-r', f'{fps:g}', '-an', '-movflags', '+faststart', str(vtmp)]
    verr = {}
    def encode_video():
        try: run(vcmd)
        except Exception as ex: verr['e'] = ex
    th = threading.Thread(target=encode_video); th.start()

    y = None; rep = {}
    if info['has_audio']:
        from . import voice as V
        emit('stage', stage='audio', msg='voice processing')
        x = cut_audio(a.video, tl)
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
    if 'e' in verr: raise verr['e']
    emit('progress', stage='cut', done=1, total=2)
    if y is not None:
        from . import voice as V
        V.encode(y, out, 'aac', '256k', video=vtmp)
        vtmp.unlink(missing_ok=True)
    else:
        vtmp.replace(out)
    save_json(out.with_suffix('.timeline.json'), tl)
    emit('progress', stage='cut', done=2, total=2)
    log(f"done: {a.out}  ({tl['duration']:.2f}s, {len(tl['segments'])} segments)  total {time.perf_counter() - T0:.1f}s")
    emit('result', ok=True, out=str(out), timeline=str(out.with_suffix('.timeline.json')), duration=tl['duration'],
         lufs=rep.get('lufs'), true_peak=rep.get('true_peak'))


if __name__ == '__main__':
    from .common import run_cli
    run_cli(main)
