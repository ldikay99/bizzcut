"""Cut a video down to the kept segments in one ffmpeg run, with voice mastering.

usage: python -m studio.cut <video> <edl.json> <out.mp4> [--no-audio-fx]

edl.json: {"segments": [{"start": 0.0, "end": 6.8}, ...], "fps": 30, "audio": "voice" | "none"}
Writes <out>.timeline.json (segment map + cut points in output time) next to the output.
"""
import argparse, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .audio import TARGET, fmt, measure, noise_floor, voice_chain
from .common import load_json, probe, run, save_json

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


def audio_graph(tl, src_has_audio):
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


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('edl'); ap.add_argument('out')
    ap.add_argument('--no-audio-fx', action='store_true', help='keep the original sound (only joins are faded)')
    a = ap.parse_args(); T0 = time.perf_counter()
    info = probe(a.video); edl = load_json(a.edl)
    fps = float(edl.get('fps') or min(round(info['fps'], 3), 30.0))
    segs = sorted(({'start': max(0.0, float(s['start'])), 'end': min(info['dur'], float(s['end']))} for s in edl['segments']), key=lambda s: s['start'])
    tl = build_timeline([s for s in segs if s['end'] > s['start']], fps)
    fx = info['has_audio'] and edl.get('audio', 'voice') != 'none' and not a.no_audio_fx

    agraph = audio_graph(tl, info['has_audio']) if info['has_audio'] else None
    nf, p1 = -45.0, None
    if fx:  # pass 1: measure the mastered, concatenated audio (and the raw one, side by side)
        nf = noise_floor(a.video)
        plain = f"loudnorm=I={TARGET['I']}:TP={TARGET['TP']}:LRA={TARGET['LRA']}:print_format=json"
        with ThreadPoolExecutor(2) as ex:
            b = ex.submit(measure, [a.video], agraph + f';[acat]{plain}[m]', 'm')
            p = ex.submit(measure, [a.video], agraph + f';[acat]{voice_chain(None, nf)}[m]', 'm')
            before, p1 = b.result(), p.result()
        print(f'pass 1 (measure)  {time.perf_counter() - T0:5.1f}s   before: {fmt(before)}', flush=True)

    graph = video_graph(tl, fps)
    if agraph:
        graph += ';' + agraph + ';[acat]' + (voice_chain(p1, nf) if fx else 'aresample=48000') + '[aout]'
    T1 = time.perf_counter()
    cmd = ['ffmpeg', '-v', 'error', '-y', '-threads', '0', '-i', a.video, '-filter_complex', graph, '-map', '[vout]']
    if agraph: cmd += ['-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000']
    cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-r', f'{fps:g}', '-movflags', '+faststart', a.out]
    run(cmd)
    print(f'pass 2 (render)   {time.perf_counter() - T1:5.1f}s', flush=True)
    save_json(Path(a.out).with_suffix('.timeline.json'), tl)
    if fx:
        after = measure([a.out], f"loudnorm=I={TARGET['I']}:TP={TARGET['TP']}:LRA={TARGET['LRA']}:print_format=json")
        print(f'after: {fmt(after)}')
    print(f"done: {a.out}  ({tl['duration']:.2f}s, {len(tl['segments'])} segments)  total {time.perf_counter() - T0:.1f}s")


if __name__ == '__main__':
    main()
