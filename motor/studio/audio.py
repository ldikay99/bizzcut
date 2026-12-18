"""Voice mastering for any file: clean, clear, compact spoken word at -14 LUFS.

usage: python -m studio.audio <in> <out> [--preset broadcast|natural|warm|bright|flat|v1] [--audio JSON] [--json]
Video inputs keep their video stream untouched (stream copy); only the audio is processed.
The processing is studio.voice (v2: neural denoise, dynamic EQ, leveler, compressor, true-peak limiter).
`--preset v1` runs the previous ffmpeg-only chain (voice_chain below, kept for comparison and as a fallback).
"""
import argparse, json, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

from .common import probe, run

TARGET = {'I': -14.0, 'TP': -1.0, 'LRA': 11.0}


def noise_floor(src, pre=''):
    """Estimate the noise floor (dBFS) from the quietest stretches, clamped to what afftdn accepts."""
    r = subprocess.run(['ffmpeg', '-v', 'info', '-nostats', '-i', str(src), '-vn', '-af',
                        (pre + ',' if pre else '') + 'highpass=f=80,astats=metadata=0:reset=0:measure_overall=Noise_floor:measure_perchannel=none',
                        '-f', 'null', '-'], capture_output=True, text=True)
    m = re.findall(r'Noise floor dB:\s*(-?[\d.]+|-inf)', r.stderr)
    nf = float(m[-1]) if m and m[-1] != '-inf' else -50.0
    return max(-60.0, min(-25.0, nf + 4))  # a few dB above the floor so afftdn catches the hiss without eating the voice


def voice_chain(measured=None, nf=-45.0):
    """The ffmpeg -af chain. `measured` = loudnorm pass-1 JSON; without it, the chain ends in a measuring loudnorm."""
    chain = [
        'highpass=f=80:p=2',                                   # rumble, handling noise, HVAC
        f'afftdn=nr=10:nf={nf:.1f}:tn=1',                      # gentle broadband denoise, tracks the noise
        'equalizer=f=300:t=q:w=1.1:g=-3',                      # mud / room boom
        'equalizer=f=3500:t=q:w=0.9:g=3',                      # presence: intelligibility
        'equalizer=f=9500:t=h:w=0.7:g=1.5',                    # a little air
        'deesser=i=0.35:m=0.5:f=0.5:s=o',                      # tame the esses the presence lift brings out
        'acompressor=threshold=-21dB:ratio=3:attack=4:release=90:knee=4:makeup=4dB',  # compact, "radio" level
    ]
    t = TARGET
    if measured:
        chain.append(f"loudnorm=I={t['I']}:TP={t['TP']}:LRA={t['LRA']}:measured_I={measured['input_i']}"
                     f":measured_TP={measured['input_tp']}:measured_LRA={measured['input_lra']}"
                     f":measured_thresh={measured['input_thresh']}:offset={measured['target_offset']}:linear=true:print_format=json")
    else:
        chain.append(f"loudnorm=I={t['I']}:TP={t['TP']}:LRA={t['LRA']}:print_format=json")
    chain.append('aresample=48000')                            # loudnorm works at 192k internally
    chain.append('alimiter=limit=0.84:attack=2:release=40:level=false')  # catch the last overs (≈ -1.5 dBFS, headroom for AAC)
    return ','.join(chain)


def parse_loudnorm(stderr):
    m = re.findall(r'\{[^{}]*"input_i"[^{}]*\}', stderr, re.S)
    if not m: raise RuntimeError('loudnorm printed no stats:\n' + stderr[-1500:])
    return json.loads(m[-1])


def measure(inputs, graph, label=None):
    """Run an audio-only filter graph that ends in a measuring loudnorm, return its JSON.
    `graph` is either an -af chain (label None) or a -filter_complex ending at [label]."""
    cmd = ['ffmpeg', '-v', 'info', '-nostats', '-hide_banner', '-threads', '0']
    for i in inputs: cmd += ['-i', str(i)]
    cmd += (['-filter_complex', graph, '-map', f'[{label}]'] if label else ['-vn', '-af', graph]) + ['-f', 'null', '-']
    return parse_loudnorm(subprocess.run(cmd, capture_output=True, text=True).stderr)


def fmt(m):
    return f"{float(m['input_i']):6.1f} LUFS  LRA {float(m['input_lra']):4.1f}  TP {float(m['input_tp']):5.1f} dBTP"


def main():
    from .common import emit, json_cli, log
    from . import voice as V
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src'); ap.add_argument('dst')
    ap.add_argument('--preset', default='broadcast', choices=[*V.PRESETS, 'v1', 'voice'])
    ap.add_argument('--audio', default='{}', help='voice settings JSON (keys of studio.voice.DEFAULTS)')
    a = ap.parse_args(); T0 = time.perf_counter()
    has_video = 'video' in run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', a.src]).stdout
    if a.preset != 'v1':
        cfg = json.loads(a.audio); cfg.setdefault('voice_preset', 'broadcast' if a.preset == 'voice' else a.preset)
        x = V.load_audio(a.src); info = {}
        y = V.process(x, cfg, log=log, info=info)
        V.encode(y, a.dst, V.codec_for(a.dst), '256k', video=a.src if has_video and not a.dst.lower().endswith(('.wav', '.mp3', '.flac', '.m4a')) else None)
        lufs, tp = info.get('lufs'), info.get('true_peak')
    else:
        nf = noise_floor(a.src)
        plain = f"loudnorm=I={TARGET['I']}:TP={TARGET['TP']}:LRA={TARGET['LRA']}:print_format=json"
        with ThreadPoolExecutor(2) as ex:   # "before" stats and pass 1 run side by side
            before = ex.submit(measure, [a.src], plain); p1 = ex.submit(measure, [a.src], voice_chain(None, nf))
            before, p1 = before.result(), p1.result()
        log(f'noise floor for afftdn: {nf:.1f} dB   [{time.perf_counter() - T0:.1f}s]')
        log('before :', fmt(before))
        cmd = ['ffmpeg', '-v', 'error', '-y', '-threads', '0', '-i', a.src, '-af', voice_chain(p1, nf)]
        cmd += (['-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-movflags', '+faststart'] if has_video else ['-map', '0:a:0'])
        cmd += ['-c:a', 'aac', '-b:a', '192k', '-ar', '48000'] if not a.dst.lower().endswith('.wav') else ['-c:a', 'pcm_s16le']
        run(cmd + [a.dst])
        after = measure([a.dst], plain); lufs, tp = float(after['input_i']), float(after['input_tp'])
        log('after  :', fmt(after))
    log(f'wrote {a.dst}  ({time.perf_counter() - T0:.1f}s)')
    emit('result', ok=True, out=a.dst, lufs=lufs, true_peak=tp)


if __name__ == '__main__':
    from .common import run_cli
    run_cli(main)
