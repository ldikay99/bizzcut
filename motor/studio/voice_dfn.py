"""Speech enhancement with DeepFilterNet3 (ONNX, 48 kHz full band): removes noise and part of the room.

The three exported networks (encoder, ERB-mask decoder, deep-filter decoder) run on whole chunks of the
recording at once; the signal processing around them (STFT, ERB features, normalisation, deep filtering) is
re-implemented here in numpy so nothing else is needed at run time.

    python -m studio.voice_dfn <in> <out.wav> [--limit-db 100] [--provider cpu|gpu]

Model: vendor/models/deepfilternet3/{enc,erb_dec,df_dec}.onnx (downloaded by setup_env.py).
"""
import argparse, os, time
from pathlib import Path

import numpy as np

from .common import MODELS

SR, FFT, HOP, NB_ERB, NB_DF, ORDER, LOOKAHEAD, CONV_LOOKAHEAD = 48000, 960, 480, 32, 96, 5, 2, 2
ALPHA = 0.99                       # feature normalisation decay (tau = 1 s at 100 frames/s, rounded like the original)
MODEL_DIR = MODELS / 'deepfilternet3'
MODEL_URL = 'https://github.com/Rikorose/DeepFilterNet/raw/main/models/DeepFilterNet3_onnx.tar.gz'


def erb_widths(sr=SR, fft=FFT, nb=NB_ERB, min_freqs=2):
    """Number of FFT bins in each ERB band (same rounding as the reference implementation)."""
    f2e = lambda f: 9.265 * np.log1p(f / (24.7 * 9.265))
    e2f = lambda e: 24.7 * 9.265 * (np.exp(e / 9.265) - 1)
    step = f2e(sr / 2) / nb; fw = sr / fft; out = []; prev = 0; over = 0
    for i in range(1, nb + 1):
        fb = int(round(e2f(i * step) / fw)); n = fb - prev - over
        if n < min_freqs: over = min_freqs - n; n = min_freqs
        else: over = 0
        out.append(n); prev = fb
    out[-1] += 1
    out[-1] -= sum(out) - (fft // 2 + 1)
    return np.array(out)


WIDTHS = erb_widths()
BAND_OF_BIN = np.repeat(np.arange(NB_ERB), WIDTHS)
_n = np.arange(FFT)
WINDOW = np.sin(0.5 * np.pi * np.sin(np.pi * (_n + 0.5) / FFT) ** 2).astype(np.float32)   # Vorbis window, w^2 overlap-adds to 1


def stft(x):
    """Frames k cover x[k*HOP - HOP : k*HOP + HOP] (zeros before the start), like the streaming original."""
    n = int(np.ceil(len(x) / HOP)) + 2
    xp = np.zeros((n + 1) * HOP, np.float32); xp[HOP:HOP + len(x)] = x
    frames = np.lib.stride_tricks.sliding_window_view(xp, FFT)[::HOP][:n]
    return (np.fft.rfft(frames * WINDOW, axis=1) / FFT).astype(np.complex64)   # analysis-side normalisation


def istft(X, length):
    fr = np.fft.irfft(X, n=FFT, axis=1).astype(np.float32) * FFT * WINDOW
    y = np.zeros((len(X) + 1) * HOP, np.float32)
    y[:len(X) * HOP] += fr[:, :HOP].reshape(-1); y[HOP:(len(X) + 1) * HOP] += fr[:, HOP:].reshape(-1)
    return y[HOP:HOP + length]


def features(X):
    """ERB features [T, 32] and normalised complex spectrum features [T, 96] (exponential mean normalisation)."""
    P = (X.real ** 2 + X.imag ** 2)
    erb = np.add.reduceat(P, np.r_[0, np.cumsum(WIDTHS)[:-1]], axis=1) / WIDTHS
    erb = 10 * np.log10(erb + 1e-10)
    out_e = np.empty_like(erb); s = np.linspace(-60, -90, NB_ERB).astype(np.float32)
    for t in range(len(erb)):
        s = erb[t] * (1 - ALPHA) + s * ALPHA; out_e[t] = (erb[t] - s) / 40
    mag = np.abs(X[:, :NB_DF]); out_s = np.empty((len(X), NB_DF), np.complex64); s = np.linspace(1e-3, 1e-4, NB_DF).astype(np.float32)
    for t in range(len(mag)):
        s = mag[t] * (1 - ALPHA) + s * ALPHA; out_s[t] = X[t, :NB_DF] / np.sqrt(s)
    return out_e.astype(np.float32), out_s


def providers(prefer='auto'):
    import onnxruntime as ort
    avail = ort.get_available_providers()
    if prefer == 'cpu': return ['CPUExecutionProvider']
    order = ['CUDAExecutionProvider', 'DmlExecutionProvider', 'CoreMLExecutionProvider', 'CPUExecutionProvider']
    return [p for p in order if p in avail]


class DeepFilterNet:
    def __init__(self, model_dir=MODEL_DIR, provider='cpu', threads=0):
        import onnxruntime as ort
        so = ort.SessionOptions(); so.log_severity_level = 3
        if threads: so.intra_op_num_threads = threads
        prov = providers(provider)
        self.enc, self.erb_dec, self.df_dec = (ort.InferenceSession(str(Path(model_dir) / f'{m}.onnx'), so, providers=prov)
                                               for m in ('enc', 'erb_dec', 'df_dec'))
        self.provider = self.enc.get_providers()[0]

    def _run(self, fe, fs):
        """Networks on one chunk of (already look-ahead shifted) features -> ERB gains [T,32], DF coefs [T,96,5] complex."""
        spec = np.stack([fs.real, fs.imag])[None].astype(np.float32)          # [1, 2, T, 96]
        e0, e1, e2, e3, emb, c0, _lsnr = self.enc.run(None, {'feat_erb': fe[None, None], 'feat_spec': spec})
        m = self.erb_dec.run(None, {'emb': emb, 'e3': e3, 'e2': e2, 'e1': e1, 'e0': e0})[0][0, 0]
        coefs = self.df_dec.run(None, {'emb': emb, 'c0': c0})[0][0]            # [T, 96, 10]
        coefs = coefs.reshape(len(coefs), NB_DF, ORDER, 2)
        return m, coefs[..., 0] + 1j * coefs[..., 1]

    def gains(self, X, chunk=None, warm=200):
        """Run the networks over the whole spectrogram in chunks (each chunk re-warms the recurrent state on the
        `warm` frames before it, so memory stays flat for long videos). On a GPU provider every call has the same
        padded shape, because each new shape costs a long graph compile there."""
        gpu = self.provider != 'CPUExecutionProvider'
        chunk = chunk or (800 if gpu else 6500)
        fe, fs = features(X)
        fe = np.concatenate([fe[CONV_LOOKAHEAD:], np.zeros((CONV_LOOKAHEAD, NB_ERB), np.float32)])   # look-ahead shift
        fs = np.concatenate([fs[CONV_LOOKAHEAD:], np.zeros((CONV_LOOKAHEAD, NB_DF), np.complex64)])
        T = len(X); M = np.empty((T, NB_ERB), np.float32); C = np.empty((T, NB_DF, ORDER), np.complex64)
        for a in range(0, T, chunk):
            s = max(0, a - warm); b = min(T, a + chunk); fe_c, fs_c = fe[s:b], fs[s:b]
            if gpu and len(fe_c) < chunk + warm:                  # pad to the one compiled shape (causal: harmless)
                p = chunk + warm - len(fe_c)
                fe_c = np.concatenate([fe_c, np.zeros((p, NB_ERB), np.float32)]); fs_c = np.concatenate([fs_c, np.zeros((p, NB_DF), np.complex64)])
            m, c = self._run(fe_c, fs_c); n = b - a
            M[a:b] = m[a - s:a - s + n]; C[a:b] = c[a - s:a - s + n]
        return M, C

    def enhance(self, x, limit_db=None, post_filter=0.0, return_mask=False):
        """x: mono float32 at 48 kHz. limit_db: max noise attenuation (e.g. 12 = gentle/natural, None = full).
        post_filter: extra suppression of residual noise between harmonics (0..0.05; 0.02 = reference value)."""
        X = stft(x); M, C = self.gains(X)
        g = M[:, BAND_OF_BIN]                                                    # [T, 481]
        Xm = X * g
        Xp = np.concatenate([np.zeros((ORDER - 1 - LOOKAHEAD, X.shape[1]), X.dtype), X, np.zeros((LOOKAHEAD, X.shape[1]), X.dtype)])
        Y = Xm.copy(); low = np.zeros((len(X), NB_DF), np.complex64)
        for n in range(ORDER):                                                   # deep filter on the low band (unmasked input)
            low += Xp[n:n + len(X), :NB_DF] * C[:, :, n]
        Y[:, :NB_DF] = low
        if post_filter > 0:
            mk = np.clip(np.abs(Y) / (np.abs(X) + 1e-12), 1e-12, 1)
            ms = np.maximum(mk * np.sin(np.pi * mk / 2), 1e-12)
            Y = Y * ((1 + post_filter) / (1 + post_filter * (mk / ms) ** 2))
        if limit_db is not None and limit_db < 99:
            lim = 10 ** (-abs(limit_db) / 20); Y = X * lim + Y * (1 - lim)
        y = istft(Y.astype(np.complex64), len(x))
        return (y, M) if return_mask else y


def ensure_model(log=print):
    """Download + unpack the model files once (about 8 MB)."""
    if all((MODEL_DIR / f'{m}.onnx').exists() for m in ('enc', 'erb_dec', 'df_dec')): return True
    import io, tarfile, urllib.request
    log('downloading DeepFilterNet3 model (8 MB)...')
    try:
        data = urllib.request.urlopen(MODEL_URL, timeout=60).read()
    except Exception as ex:
        log(f'  could not download the denoiser model: {ex}'); return False
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as tf:
        for mem in tf.getmembers():
            name = os.path.basename(mem.name)
            if name in ('enc.onnx', 'erb_dec.onnx', 'df_dec.onnx', 'config.ini') and mem.isfile():
                (MODEL_DIR / name).write_bytes(tf.extractfile(mem).read())
    return all((MODEL_DIR / f'{m}.onnx').exists() for m in ('enc', 'erb_dec', 'df_dec'))


if __name__ == '__main__':
    from .voice import load_audio, save_wav
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src'); ap.add_argument('dst'); ap.add_argument('--limit-db', type=float, default=100)
    ap.add_argument('--pf', type=float, default=0.0); ap.add_argument('--provider', default='cpu')
    a = ap.parse_args(); ensure_model()
    x = load_audio(a.src); t = time.perf_counter(); dfn = DeepFilterNet(provider=a.provider)
    y = dfn.enhance(x, a.limit_db, a.pf)
    print(f'{dfn.provider}: {len(x) / SR:.1f}s of audio in {time.perf_counter() - t:.2f}s')
    save_wav(a.dst, y)
