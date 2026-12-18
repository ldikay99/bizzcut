"""Time an export stage by stage, and compare two exports frame by frame.

    python tools/bench_export.py run <cut.mp4> <plan.json> <out.mp4> [--preset reels-1080] [--fresh] [--log run.log] [--engine DIR]
    python tools/bench_export.py compare <a.mp4> <b.mp4>

run      runs `python -m studio export ... --json` from this checkout and prints the wall time of every stage the
         engine reports (its `stages` result field, else the gaps between its stage events), the CPU time of the whole
         process tree (user + sys) and how busy the machine was. --fresh empties the render and audio caches of the cut
         first (the person matte / face track is kept: it belongs to the cut, not to the export) - a first export.
         Every output line is written to --log with its time since the start. --engine runs the engine of another copy
         of the code (an export of the commit to compare with), default this checkout. Unknown flags go to the export.
compare  PSNR and largest per-pixel difference over every frame (Y, U and V planes as decoded), frame counts,
         integrated loudness and true peak of both files.
"""
import argparse, json, os, shutil, subprocess, sys, threading, time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent


def _cpu_children():
    try:
        import resource
        r = resource.getrusage(resource.RUSAGE_CHILDREN); return r.ru_utime + r.ru_stime
    except ImportError:                                           # Windows: no rusage; the wall times still work
        return None


def run(cut, plan, out, preset, fresh, log_path, extra, engine=None):
    if fresh:
        wd = Path(cut).resolve().parent / f'{Path(cut).stem}.studio'
        for sub in ('render_cache', 'audio_cache', 'export_cache'):
            shutil.rmtree(wd / sub, ignore_errors=True)
    env = dict(os.environ, RS_DEBUG='1')
    cmd = [sys.executable, '-m', 'studio', 'export', str(cut), str(plan), str(out), '--preset', preset, *extra, '--json']
    t0 = time.perf_counter(); c0 = _cpu_children(); lines = []; result = {}; marks = []
    p = subprocess.Popen(cmd, cwd=engine or ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)
    def pump(stream, tag):
        for ln in stream:
            dt = time.perf_counter() - t0; lines.append(f'{dt:8.2f} {tag} {ln.rstrip()}')
            if tag == 'out':
                try: ev = json.loads(ln)
                except ValueError: continue
                if ev.get('event') == 'stage': marks.append((dt, ev.get('stage'), ev.get('msg', '')))
                if ev.get('event') == 'result': result.update(ev)
    th = [threading.Thread(target=pump, args=(p.stdout, 'out')), threading.Thread(target=pump, args=(p.stderr, 'err'))]
    for t in th: t.start()
    load0 = os.getloadavg()[0] if hasattr(os, 'getloadavg') else None
    code = p.wait()
    for t in th: t.join()
    wall = time.perf_counter() - t0; c1 = _cpu_children()
    if log_path: Path(log_path).write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print(f'export {"ok" if code == 0 else f"FAILED ({code})"}: {wall:.1f}s wall' + (f', {c1 - c0:.0f}s CPU (x{(c1 - c0) / wall:.1f} cores busy)' if c0 is not None else '')
          + (f', load before {load0:.1f}' if load0 is not None else ''))
    if result.get('stages'):
        for k, v in result['stages'].items(): print(f'  {k:16s} {v:7.1f}s')
    else:
        for (t, s, m), nxt in zip(marks, [m[0] for m in marks[1:]] + [wall]): print(f'  {s:10s} {nxt - t:7.1f}s  {m}')
    for k in ('cached_chunks', 'rendered_chunks', 'reused', 'bytes'):
        if k in result: print(f'  {k}: {result[k]}')
    if code != 0: print('\n'.join(lines[-15:]))
    return code


def _frames(path, w, h):
    """yuv420p frames of a video, one at a time (Y, U, V as one flat uint8 array)."""
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', str(path), '-map', '0:v:0', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-'],
                         stdout=subprocess.PIPE)
    n = w * h * 3 // 2
    while True:
        b = p.stdout.read(n)
        if len(b) < n: break
        yield np.frombuffer(b, np.uint8)
    p.wait()


def _probe(path):
    j = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height,nb_frames,codec_name',
                                   '-show_entries', 'format=duration', '-of', 'json', str(path)], capture_output=True, text=True).stdout)
    v = next(s for s in j['streams'] if s['codec_type'] == 'video')
    return v['width'], v['height'], float(j['format']['duration'])


def _loudness(path):
    err = subprocess.run(['ffmpeg', '-v', 'info', '-nostats', '-i', str(path), '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    tail = err[err.rfind('Summary:'):]
    val = lambda key: float(tail.split(key, 1)[1].split()[0]) if key in tail else None
    return val('I:'), val('Peak:')


def compare(a, b):
    wa, ha, da = _probe(a); wb, hb, db = _probe(b)
    if (wa, ha) != (wb, hb): print(f'different sizes {wa}x{ha} vs {wb}x{hb}'); return 1
    mse, mx, n, worst = [], 0, 0, (0, -1)
    for fa, fb in zip(_frames(a, wa, ha), _frames(b, wb, hb)):
        d = np.abs(fa.astype(np.int16) - fb.astype(np.int16)); m = int(d.max())
        mse.append(float(np.mean(d.astype(np.float32) ** 2))); mx = max(mx, m)
        if m > worst[0]: worst = (m, n)
        n += 1
    mse = np.array(mse); psnr = lambda e: 99.0 if e == 0 else 10 * np.log10(255 ** 2 / e)
    la, lb = _loudness(a), _loudness(b)
    print(f'frames {n} ({da:.2f}s vs {db:.2f}s)  PSNR mean {psnr(mse.mean()):.2f} dB, worst frame {psnr(mse.max()):.2f} dB, '
          f'identical frames {int((mse == 0).sum())}/{n}, max abs diff {mx} (frame {worst[1]})')
    print(f'loudness {la[0]} vs {lb[0]} LUFS, true peak {la[1]} vs {lb[1]} dBTP')
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    r = sub.add_parser('run'); r.add_argument('cut'); r.add_argument('plan'); r.add_argument('out')
    r.add_argument('--preset', default='reels-1080'); r.add_argument('--fresh', action='store_true'); r.add_argument('--log'); r.add_argument('--engine')
    c = sub.add_parser('compare'); c.add_argument('a'); c.add_argument('b')
    a, extra = ap.parse_known_args()
    sys.exit(run(a.cut, a.plan, a.out, a.preset, a.fresh, a.log, extra, a.engine) if a.cmd == 'run' else compare(a.a, a.b))


if __name__ == '__main__':
    main()
