"""Hardware profile: measured once per machine, cached in ~/.reel-studio/hw-<hostname>.json.

    python -m studio.hw            show the profile (measures it the first time, ~20 s)
    python -m studio.hw --force    measure again (new GPU/driver, changed power settings)
    python -m studio.hw --transcribe <video|audio>   measure the transcription backends on that speech

Nothing here assumes a particular machine. It finds out:
  workers   how many render processes still add throughput (a 15 W laptop saturates early, a desktop scales on)
  encoder   the fastest H.264 encoder that really works with that many parallel sessions
            (NVENC / QuickSync / AMF / VideoToolbox / libx264 - listed by ffmpeg is not enough, drivers can be missing)
  onnx      ONNX Runtime providers that really run the matting model, fastest first, with ms/frame
  transcribe  the speech-to-text backends that decode at the same time (CUDA / Intel GPU / NPU / Apple / CPU),
            measured on the first real speech the engine transcribes (or: python -m studio.hw --transcribe <video>)
"""
import argparse, json, os, platform, shutil, socket, subprocess, sys, tempfile, threading, time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

CACHE = Path.home() / '.reel-studio' / f'hw-{socket.gethostname()}.json'
HW_ENCODERS = ['h264_nvenc', 'h264_videotoolbox', 'h264_qsv', 'h264_amf']
ENC_ARGS = {
    'libx264': ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-threads', '2'],
    'h264_nvenc': ['-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'hq', '-rc', 'vbr', '-cq', '19', '-b:v', '0'],
    'h264_qsv': ['-c:v', 'h264_qsv', '-global_quality', '18', '-look_ahead', '0'],
    'h264_amf': ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', '18', '-qp_p', '20'],
    'h264_videotoolbox': ['-c:v', 'h264_videotoolbox', '-q:v', '65'],
}
MEASURE_S, MEASURE_MIN = 60.0, 30.0   # seconds of speech the transcription backends are timed on; least audio to measure on
ONNX_ORDER = ['CUDAExecutionProvider', 'DmlExecutionProvider', 'CoreMLExecutionProvider', 'OpenVINOExecutionProvider', 'CPUExecutionProvider']


def _burn(_):
    """Fixed single-thread workload shaped like rendering (numpy/OpenCV on full-HD float frames)."""
    import numpy as np, cv2
    cv2.setNumThreads(1); a = np.random.rand(960, 540, 3).astype(np.float32); t = time.perf_counter()
    for _ in range(12): a = cv2.GaussianBlur(a * 0.99 + 0.01, (5, 5), 0)
    return time.perf_counter() - t


def calibrate_workers(log=print):
    """Smallest process count that reaches ~93% of the best measured throughput."""
    n_cpu = os.cpu_count() or 4; best, res = 0, {}
    counts = sorted({1, 2, 3, 4, 6, 8, 12, 16, 24, 32, n_cpu} & set(range(1, n_cpu + 1)))
    with ProcessPoolExecutor(n_cpu) as ex:
        list(ex.map(_burn, range(n_cpu)))                       # warm the pool (spawn cost)
        for n in counts:
            for _ in range(2):                                  # best of two: a moment of outside load is not the limit
                t = time.perf_counter(); list(ex.map(_burn, range(n * 3))); res[n] = max(res.get(n, 0), n * 3 / (time.perf_counter() - t))
            best = max(best, res[n])
            if n >= 4 and res[n] < best * 1.03 and res[n] <= max(res[m] for m in res if m < n) * 1.03: break   # stopped scaling
    pick = min(n for n in res if res[n] >= 0.93 * best)
    log('  workers: ' + '  '.join(f'{n}->{v:.1f}/s' for n, v in res.items()) + f'  => {pick}')
    return pick


def _ram_gb():
    """Memory this process may use in GB (the container limit when there is one), or None when unknown."""
    try:
        if sys.platform == 'win32':
            import ctypes
            class MS(ctypes.Structure):
                _fields_ = [('len', ctypes.c_ulong), ('load', ctypes.c_ulong)] + [(k, ctypes.c_ulonglong) for k in
                            ('total', 'avail', 'ptotal', 'pavail', 'vtotal', 'vavail', 'xavail')]
            m = MS(); m.len = ctypes.sizeof(MS)
            return m.total / 2 ** 30 if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)) else None
        total = os.sysconf('SC_PAGE_SIZE') * os.sysconf('SC_PHYS_PAGES')
        lim = Path('/sys/fs/cgroup/memory.max')
        if lim.exists() and lim.read_text().strip().isdigit(): total = min(total, int(lim.read_text()))
        return total / 2 ** 30
    except (OSError, ValueError, AttributeError):
        return None


def render_workers(prof):
    """Render processes to use: the measured count, but at least a quarter of the threads (as memory allows, ~2.5 GB
    per process with its encoder at 1080p). The measurement runs once, and a busy moment makes it pick too few: a
    loaded 8-thread desktop measured 1, while 2 export ~15-20 % faster on it even under that load (2 still leave
    the threads that each process's encoder and OpenCV use)."""
    n = max(1, (os.cpu_count() or 4) // 4); ram = _ram_gb()
    if ram: n = min(n, max(1, int(ram // 2.5)))
    return max(int(prof.get('workers') or 1), n)


def _encode_ok(enc, n, seconds=1.0):
    """Run n parallel 1080x1920 encodes; returns wall seconds or None if any fails."""
    tmp = Path(tempfile.mkdtemp(prefix='rs_hw_')); procs = []; t = time.perf_counter()
    for j in range(n):
        procs.append(subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'testsrc2=s=1080x1920:d={seconds}:r=30',
                                       *ENC_ARGS[enc], '-pix_fmt', 'yuv420p' if enc == 'libx264' else 'nv12', str(tmp / f'{j}.mp4')],
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    codes = [p.wait() for p in procs]                          # wait for every one, even after a failure
    ok = all(c == 0 for c in codes) and all((tmp / f'{j}.mp4').exists() and (tmp / f'{j}.mp4').stat().st_size > 1000 for j in range(n))
    shutil.rmtree(tmp, ignore_errors=True)
    return time.perf_counter() - t if ok else None


def pick_encoder(workers, log=print):
    listed = subprocess.run(['ffmpeg', '-hide_banner', '-encoders'], capture_output=True, text=True).stdout
    timings = {'libx264': _encode_ok('libx264', workers)}
    for enc in HW_ENCODERS:
        if f' {enc} ' in listed:
            timings[enc] = _encode_ok(enc, workers)
    log('  encoders (' + f'{workers} parallel): ' + '  '.join(f'{k} {"fail" if v is None else f"{v:.1f}s"}' for k, v in timings.items()))
    ok = {k: v for k, v in timings.items() if v is not None}
    return min(ok, key=ok.get), {k: v for k, v in timings.items()}


def onnx_profile(model_path, log=print):
    """ms/frame of the matting model on every provider that actually runs it."""
    try:
        import numpy as np, onnxruntime as ort
    except ImportError:
        return []
    out = []
    for p in [p for p in ONNX_ORDER if p in ort.get_available_providers()]:
        try:
            so = ort.SessionOptions(); so.log_severity_level = 3
            s = ort.InferenceSession(str(model_path), so, providers=[p])
            if s.get_providers()[0] != p: continue                     # silently fell back to CPU
            x = np.random.rand(1, 3, 960, 540).astype(np.float32); rec = [np.zeros((1, 1, 1, 1), np.float32)] * 4; dt = []
            for _ in range(8):
                t = time.perf_counter()
                _, _, *rec = s.run(None, {'src': x, 'r1i': rec[0], 'r2i': rec[1], 'r3i': rec[2], 'r4i': rec[3], 'downsample_ratio': np.array([0.5], np.float32)})
                dt.append(time.perf_counter() - t)
            out.append({'provider': p, 'ms': round(sorted(dt[3:])[len(dt[3:]) // 2] * 1000, 1)})
        except Exception as ex:   # driver missing, unsupported op...
            log(f'  onnx {p}: unusable ({str(ex).splitlines()[0][:80]})')
    log('  onnx: ' + '  '.join(f"{o['provider'].replace('ExecutionProvider', '')} {o['ms']} ms" for o in out))
    return out


def _wer(ref, hyp):
    """word error rate of hyp against ref (lists of words)"""
    d = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, d[0] = d[0], i
        for j, h in enumerate(hyp, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (r != h))
    return d[-1] / max(1, len(ref))


def measure_transcribe(audio, model='small', log=print):
    """Every available backend decodes the same real speech (up to MEASURE_S of it); one whose words disagree badly
    with the CPU's (a broken driver, a bad conversion) is out. The fastest wins, and more workers join it only while
    they really finish more speech per second together (an NPU next to an iGPU next to the CPU cores; two CPU workers
    of half the threads each on a hybrid laptop chip)."""
    from . import transcribe as T
    sample = audio[:int(MEASURE_S * T.SR)]; secs = len(sample) / T.SR; half = max(2, (os.cpu_count() or 4) // 2)
    label = lambda sp: sp['backend'] + (f" x{sp['threads']}" if sp.get('threads') else '')
    def wall(bs):
        t = time.perf_counter(); ths = [threading.Thread(target=b.run, args=(sample, None)) for b in bs]
        for th in ths: th.start()
        for th in ths: th.join()
        return time.perf_counter() - t
    cands = [{'backend': 'cpu'}, {'backend': 'cpu', 'threads': half}] + [{'backend': b} for b in T.available() if b != 'cpu']
    res, ref = [], None
    for spec in cands:                                                 # the CPU first: its words are the reference
        try:
            t = time.perf_counter(); b = T.make(spec['backend'], model, spec.get('threads', 0)).load(); tl = time.perf_counter() - t
            b.run(sample[:T.SR * 5], None)                                # warm-up: first-call allocations, kernel choice
            t = time.perf_counter(); segs, lang, _ = b.run(sample, None); tr = time.perf_counter() - t
        except Exception as ex:
            log(f'  transcribe {label(spec)}: unusable ({(str(ex).splitlines() or [type(ex).__name__])[0][:90]})'); continue
        words = [''.join(c for c in w['w'].lower() if c.isalnum()) for s in segs for w in s['words']]
        words = [w for w in words if w]
        ref = words if ref is None else ref
        wer = round(_wer(ref, words), 3); ok = bool(words) and wer <= 0.35
        res.append({**spec, 'load_s': round(tl, 1), 'rtf': round(tr / secs, 3), 'wer_vs_cpu': wer, 'language': lang, 'ok': ok})
        log(f'  transcribe {label(spec)}: {tr:.1f}s for {secs:.0f}s of speech (x{secs / tr:.1f} real time), load {tl:.1f}s, '
            f'words {wer:.0%} apart from the cpu')
    good = sorted((r for r in res if r['ok']), key=lambda r: r['rtf'])
    if not good: return [{'backend': 'cpu'}], res
    spec = lambda r: {k: r[k] for k in ('backend', 'threads') if k in r}
    remotes = {}                                   # workers at once run as they will: each in a process of its own
    def remote(sp, n=0):
        key = (label(sp), n)
        if key not in remotes:
            remotes[key] = T.make(sp['backend'], model, sp.get('threads', 0), process=True).load(); remotes[key].run(sample[:T.SR * 5], None)
        return remotes[key]
    def together(specs, rate):
        """speech per second with these workers at once (0 when one of them cannot run so); logged and kept"""
        try:
            ws = [None] * len(specs); errs = []
            def up(i, sp):
                try: ws[i] = remote(sp, specs[:i].count(sp))
                except Exception as ex: errs.append(ex)
            ths = [threading.Thread(target=up, args=(i, sp)) for i, sp in enumerate(specs)]
            for th in ths: th.start()
            for th in ths: th.join()
            if errs: raise errs[0]
            r = len(ws) * secs / wall(ws)
        except Exception as ex:
            log(f"  transcribe {' + '.join(map(label, specs))} at once: unusable ({(str(ex).splitlines() or [type(ex).__name__])[0][:90]})"); return 0
        log(f"  transcribe {' + '.join(map(label, specs))} at once: x{r:.1f} real time (before x{rate:.1f})")
        res.append({'together': [label(s) for s in specs], 'rtf': round(1 / r, 3)}); return r
    rate = 1 / good[0]['rtf']
    dev = lambda r: 'cpu' if r['backend'] in ('cpu', 'ov-cpu') else r['backend']
    try:
        if dev(good[0]) == 'cpu':
            # no other device beats the CPU: one worker with every thread, or two with half each (hybrid chips scale so)
            two = [{'backend': 'cpu', 'threads': half}] * 2
            if good[0]['backend'] != 'cpu': return [spec(good[0])], res
            return (two if together(two, rate) >= rate * 1.12 else [spec(good[0])]), res
        # the best device, then each other device while it really adds speech per second (an NPU next to the iGPU,
        # the CPU next to both). The CPU joins as faster-whisper with half its threads: the device workers need some of it
        plan, devices = [spec(good[0])], {dev(good[0])}
        for r in good[1:]:
            if dev(r) in devices or (dev(r) == 'cpu' and not (r['backend'] == 'cpu' and r.get('threads'))): continue
            r2 = together(plan + [spec(r)], rate)
            if r2 >= rate * 1.12: plan.append(spec(r)); devices.add(dev(r)); rate = r2
        return plan, res
    finally:
        for b in remotes.values(): b.close()


def transcriber(audio=None, model='small', force=False, log=print):
    """The measured transcription plan of this machine, e.g. [{'backend': 'ov-gpu'}, {'backend': 'cpu', 'threads': 7}]:
    measured once on real speech (the first audio of at least MEASURE_MIN seconds), kept in the profile and measured
    again when the backends on offer change (new GPU, driver, package). Until then: the CPU, which always works."""
    from . import transcribe as T
    prof = json.loads(CACHE.read_text()) if CACHE.exists() else {}
    avail = T.available(); t = prof.get('transcribe') or {}
    if not force and t.get('model') == model and t.get('available') == avail and t.get('plan'): return t['plan']
    if audio is None or len(audio) < MEASURE_MIN * T.SR: return [{'backend': 'cpu'}]
    log(f"Measuring transcription on this machine once ({', '.join(avail)})...")
    t0 = time.perf_counter(); plan, res = measure_transcribe(audio, model, log)
    prof = json.loads(CACHE.read_text()) if CACHE.exists() else {}      # profile() may have run meanwhile
    prof['transcribe'] = {'model': model, 'available': avail, 'plan': plan, 'measured': res, 'at': time.strftime('%Y-%m-%d %H:%M')}
    CACHE.parent.mkdir(parents=True, exist_ok=True); CACHE.write_text(json.dumps(prof, indent=1))
    log(f"  => transcription on {' + '.join(p['backend'] + (' x' + str(p['threads']) if p.get('threads') else '') for p in plan)}"
        f"  ({time.perf_counter() - t0:.0f}s, saved {CACHE})")
    return plan


def profile(force=False, log=print):
    if CACHE.exists() and not force:
        return json.loads(CACHE.read_text())
    from .common import MODELS
    log(f'Measuring this machine once ({platform.processor() or platform.machine()}, {os.cpu_count()} threads)...')
    t = time.perf_counter(); workers = calibrate_workers(log)
    enc, enc_t = pick_encoder(workers, log)
    onnx = onnx_profile(MODELS / 'rvm_mobilenetv3.onnx', log) if (MODELS / 'rvm_mobilenetv3.onnx').exists() else []
    prof = {'host': socket.gethostname(), 'system': platform.platform(), 'cpu_threads': os.cpu_count(), 'workers': workers,
            'encoder': enc, 'encoder_timings': enc_t, 'onnx': onnx, 'measured': time.strftime('%Y-%m-%d %H:%M')}
    old = json.loads(CACHE.read_text()).get('transcribe') if CACHE.exists() else None
    if old: prof['transcribe'] = old                                     # measured on speech, not here: keep it
    CACHE.parent.mkdir(parents=True, exist_ok=True); CACHE.write_text(json.dumps(prof, indent=1))
    log(f'  => {workers} workers, encoder {enc}, matting on {onnx[0]["provider"] if onnx else "mediapipe (no onnxruntime)"}  ({time.perf_counter() - t:.0f}s, saved {CACHE})')
    return prof


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--force', action='store_true'); ap.add_argument('--model', default='small')
    ap.add_argument('--transcribe', metavar='MEDIA', help='measure the transcription backends on the speech of this file')
    a = ap.parse_args()
    if a.transcribe:
        from .transcribe import read_audio
        transcriber(read_audio(a.transcribe), a.model, force=True)
    print(json.dumps(profile(a.force), indent=1))
