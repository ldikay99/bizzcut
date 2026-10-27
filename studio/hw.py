"""Hardware profile: measured once per machine, cached in ~/.reel-studio/hw-<hostname>.json.

    python -m studio.hw            show the profile (measures it the first time, ~20 s)
    python -m studio.hw --force    measure again (new GPU/driver, changed power settings)

Nothing here assumes a particular machine. It finds out:
  workers   how many render processes still add throughput (a 15 W laptop saturates early, a desktop scales on)
  encoder   the fastest H.264 encoder that really works with that many parallel sessions
            (NVENC / QuickSync / AMF / VideoToolbox / libx264 - listed by ffmpeg is not enough, drivers can be missing)
  onnx      ONNX Runtime providers that really run the matting model, fastest first, with ms/frame
"""
import argparse, json, os, platform, shutil, socket, subprocess, sys, tempfile, time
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
            t = time.perf_counter(); list(ex.map(_burn, range(n * 3))); res[n] = n * 3 / (time.perf_counter() - t)
            best = max(best, res[n])
            if n >= 4 and res[n] < best * 1.03 and res[n] <= max(res[m] for m in res if m < n) * 1.03: break   # stopped scaling
    pick = min(n for n in res if res[n] >= 0.93 * best)
    log('  workers: ' + '  '.join(f'{n}->{v:.1f}/s' for n, v in res.items()) + f'  => {pick}')
    return pick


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
    CACHE.parent.mkdir(parents=True, exist_ok=True); CACHE.write_text(json.dumps(prof, indent=1))
    log(f'  => {workers} workers, encoder {enc}, matting on {onnx[0]["provider"] if onnx else "mediapipe (no onnxruntime)"}  ({time.perf_counter() - t:.0f}s, saved {CACHE})')
    return prof


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--force', action='store_true'); a = ap.parse_args()
    print(json.dumps(profile(a.force), indent=1))
