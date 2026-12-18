"""ONNX Runtime sessions on the fastest provider that gives the right answer.

Some GPU drivers run a graph fast but wrong (seen: DirectML on an integrated GPU returns encoder features off by more
than their own scale for the object model, while the CPU is exact). So a GPU provider is used for a model only after
a one-time check against the CPU on a fixed random input: every output within 2 % (mean absolute error over mean
magnitude). The verdict is kept per model folder, provider and ONNX Runtime version in <folder>/providers.json.
"""
import json, time
from pathlib import Path

import numpy as np

TOLERANCE = 0.02


def _feed(sess, seed=0, fill=None):
    rs = np.random.RandomState(seed)
    out = {}
    for i in sess.get_inputs():
        shp = [d if isinstance(d, int) else 2 for d in i.shape]
        if i.type == 'tensor(float)':
            out[i.name] = (rs.rand(*shp).astype(np.float32) - 0.5) * 2
        elif i.type in ('tensor(int64)', 'tensor(int32)'):
            out[i.name] = np.ones(shp, np.int64 if i.type.endswith('64)') else np.int32)
        else:
            out[i.name] = np.zeros(shp, np.bool_)
    if fill:
        out.update(fill(out) or {})
    return out


def _rel(a, b):
    a = np.asarray(a, np.float64); b = np.asarray(b, np.float64)
    return float(np.abs(a - b).mean() / (np.abs(a).mean() + 1e-6))


def sessions(folder, names, providers=None, threads=0, fill=None, log=None):
    """{name: InferenceSession} for folder/<name>.onnx on one provider, and that provider. A GPU provider is only
    used when its answers match the CPU's (cached verdict). fill(feed) may adjust the probe input (masks, labels)."""
    import onnxruntime as ort
    folder = Path(folder)
    if providers is None:
        from .matting import providers as order
        providers = order() or ['CPUExecutionProvider']
    so = ort.SessionOptions(); so.log_severity_level = 3
    if threads:
        so.intra_op_num_threads = threads
    vfile = folder / 'providers.json'
    try:
        verdicts = json.loads(vfile.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        verdicts = {}
    cpu = None
    last = None
    for p in providers:
        key = f'{p}|{ort.__version__}'
        if p != 'CPUExecutionProvider' and verdicts.get(key) is False:
            continue
        try:
            ss = {n: ort.InferenceSession(str(folder / f'{n}.onnx'), so, providers=[p]) for n in names}
            if any(s.get_providers()[0] != p for s in ss.values()):
                continue                                          # silently fell back to the CPU
        except Exception as ex:                                   # driver missing, op not supported
            last = ex
            continue
        if p != 'CPUExecutionProvider' and key not in verdicts:
            tic = time.perf_counter()
            if cpu is None:
                cpu = {n: ort.InferenceSession(str(folder / f'{n}.onnx'), so, providers=['CPUExecutionProvider']) for n in names}
            ok = True
            for n in names:
                x = _feed(cpu[n], fill=fill)
                worst = max(_rel(a, b) for a, b in zip(cpu[n].run(None, x), ss[n].run(None, x)))
                if worst > TOLERANCE:
                    ok = False
                    if log:
                        log(f'  {folder.name}: {p.replace("ExecutionProvider", "")} gives wrong results for {n} '
                            f'({worst * 100:.0f} % off the CPU): using the next provider')
                    break
            verdicts[key] = ok
            try:
                vfile.write_text(json.dumps(verdicts, indent=1), encoding='utf-8')
            except OSError:
                pass
            if log and ok:
                log(f'  {folder.name}: {p.replace("ExecutionProvider", "")} checked against the CPU in {time.perf_counter() - tic:.1f} s')
            if not ok:
                continue
        return ss, p
    raise RuntimeError(f'no ONNX Runtime provider could run {folder.name}: {last}')
