"""Speech to word-timed text on the fastest engine this machine really runs - measured once, never assumed.

usage: python -m studio.transcribe <audio|video> [--out words.json] [--lang es] [--model small] [--backend auto|cpu|cuda|ov-gpu|ov-npu|ov-cpu|mlx|a+b]

Every backend gets the same input and gives the same output: the audio is split into pieces of about a minute at
quiet moments; inside a piece silero VAD drops the silences and merges speech into windows of up to 30 s, decoded
greedily without previous-text conditioning, words timed on the model's cross-attention. Pieces are handed back in
time order as they finish, so callers can fill a transcript in while the rest is still being decoded.

Backends (studio.hw measures them on real speech and keeps the order per machine; `cpu` ends every chain):
  cuda     faster-whisper on an NVIDIA GPU, float16
  ov-gpu   OpenVINO GenAI on an Intel GPU, int8 model         (optional: pip install openvino-genai)
  ov-npu   OpenVINO GenAI on an Intel NPU
  ov-cpu   OpenVINO GenAI on the CPU
  mlx      mlx-whisper on Apple silicon                         (optional: pip install mlx-whisper)
  cpu      faster-whisper int8 on the CPU
Several backends can work at once (an iGPU next to the CPU cores): each takes the next piece when it is free.
"""
import argparse, json, os, platform, queue, re, subprocess, sys, threading, time, wave
from pathlib import Path

import numpy as np

SR = 16000
PIECE = 60.0               # seconds of audio per piece: the unit of progress, of parallel work and of the measurement
OV_CACHE = Path.home() / '.reel-studio' / 'ov-cache'   # compiled GPU/NPU kernels (the first load compiles for minutes)
OV_REPO = 'OpenVINO/whisper-{}-int8-ov'
MLX_REPO = 'mlx-community/whisper-{}-mlx'
BATCH = {'cuda': 16, 'cpu': 8}
BEAM = 1                   # decoding beam of faster-whisper (--beam); OpenVINO GenAI and MLX decode greedily (GenAI 2026.4 fails
                           # on beams with word timestamps)


def read_audio(path):
    """16 kHz mono float32: a 16 kHz mono 16-bit WAV is read directly, anything else is decoded by ffmpeg."""
    try:
        with wave.open(str(path), 'rb') as w:
            if w.getframerate() == SR and w.getnchannels() == 1 and w.getsampwidth() == 2:
                return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    except (wave.Error, EOFError):
        pass
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def pieces(audio, every=PIECE):
    """[(a, b)] sample ranges of about `every` seconds, each boundary at the quietest 0.1 s within 10 s of its target."""
    n = len(audio); hop = SR // 10
    if n <= every * 1.5 * SR: return [(0, n)]
    rms = np.sqrt(np.mean(audio[:n // hop * hop].reshape(-1, hop) ** 2, axis=1) + 1e-12)
    cuts, t = [0], every
    while (t + every * 0.5) * SR < n:
        lo, hi = int((t - 10) * 10), int((t + 10) * 10)
        lo = max(lo, cuts[-1] // hop + 50)                                 # never a piece shorter than 5 s
        k = lo + int(np.argmin(rms[lo:hi])) if hi > lo else int(t * 10)
        cuts.append(k * hop + hop // 2); t = cuts[-1] / SR + every
    cuts.append(n)
    return list(zip(cuts, cuts[1:]))


def _seg(s, e, text, words):
    return {'s': round(float(s), 2), 'e': round(float(e), 2), 'text': text.strip(),
            'words': [{'w': w.strip(), 's': round(float(a), 2), 'e': round(float(b), 2)} for w, a, b in words if w.strip()]}


def _hf_model(repo):
    """Local snapshot of a Hugging Face model repo; downloaded once (the network is only asked when it is missing)."""
    from huggingface_hub import snapshot_download
    try: return snapshot_download(repo, local_files_only=True)
    except Exception: return snapshot_download(repo)


# ---------- backends ----------
class Faster:
    """faster-whisper (CTranslate2) batched pipeline: CUDA float16 or CPU int8."""
    def __init__(self, name, model, threads=0):
        self.name, self.model, self.threads = name, model, threads
        self.device = 'cuda' if name == 'cuda' else 'cpu'

    def load(self):
        from faster_whisper import BatchedInferencePipeline, WhisperModel
        kw = dict(device=self.device, compute_type='float16' if self.device == 'cuda' else 'int8', cpu_threads=self.threads or os.cpu_count() or 4)
        try: m = WhisperModel(self.model, local_files_only=True, **kw)    # no network round trip when it is on disk
        except Exception as ex:
            if self.device == 'cuda' and 'cuda' in str(ex).lower(): raise
            m = WhisperModel(self.model, **kw)
        self.pipe = BatchedInferencePipeline(m); return self

    def run(self, audio, lang):
        segs, info = self.pipe.transcribe(audio, language=lang, word_timestamps=True, beam_size=BEAM, batch_size=BATCH[self.device])
        out = [_seg(s.start, s.end, s.text, [(w.word, w.start, w.end) for w in (s.words or [])]) for s in segs]
        return out, info.language, info.language_probability


class OpenVINO:
    """OpenVINO GenAI WhisperPipeline (Intel GPU / NPU / CPU) fed the same VAD windows as faster-whisper."""
    def __init__(self, name, model):
        self.name, self.model, self.device = name, model, name.split('-')[1].upper()

    def load(self):
        import openvino_genai as g
        OV_CACHE.mkdir(parents=True, exist_ok=True)
        self.pipe = g.WhisperPipeline(_hf_model(OV_REPO.format(self.model)), self.device, word_timestamps=True, CACHE_DIR=str(OV_CACHE))
        # text tokens only, words timed on the cross-attention (as faster-whisper's batched mode): decoding with
        # timestamp tokens dropped the end of some windows and repeated words at their edges
        self.cfg = self.pipe.get_generation_config()
        self.cfg.task = 'transcribe'; self.cfg.return_timestamps = False; self.cfg.word_timestamps = True
        return self

    def run(self, audio, lang):
        from faster_whisper.vad import SpeechTimestampsMap, VadOptions, collect_chunks, get_speech_timestamps
        ts = get_speech_timestamps(audio, VadOptions(max_speech_duration_s=30, min_silence_duration_ms=160))
        if not ts: return [], lang, 0.0
        chunks, meta = collect_chunks(audio, ts, max_duration=30); tmap = SpeechTimestampsMap(ts, SR)
        self.cfg.language = f'<|{lang}|>' if lang else None              # None: the model picks per window
        out = []
        for chunk, m in zip(chunks, meta):
            r = self.pipe.generate(chunk, self.cfg); off = m['offset']; words = []
            for w in r.words or []:
                i = tmap.get_chunk_index(off + (w.start_ts + w.end_ts) / 2)
                words.append((w.word, tmap.get_original_time(off + w.start_ts, i), tmap.get_original_time(off + w.end_ts, i)))
            if words: out.append(_seg(words[0][1], words[-1][2], r.texts[0] if r.texts else '', words))   # one segment per window
        return out, lang, 1.0 if lang else 0.0


class MLX:
    """mlx-whisper on Apple silicon (Metal)."""
    def __init__(self, name, model):
        self.name, self.model = name, model

    def load(self):
        import mlx_whisper
        self.mod = mlx_whisper; self.repo = _hf_model(MLX_REPO.format(self.model)); return self

    def run(self, audio, lang):
        r = self.mod.transcribe(audio, path_or_hf_repo=self.repo, word_timestamps=True, language=lang, condition_on_previous_text=False,
                                temperature=0.0)
        out = [_seg(s['start'], s['end'], s['text'], [(w['word'], w['start'], w['end']) for w in s.get('words', [])]) for s in r['segments']]
        return out, r.get('language') or lang, 1.0


def detect_language(audio, model, workers):
    """(language, probability) of the first speech (up to two 30 s windows of it, silences skipped), decided once so
    every piece is decoded in it. Whisper's own language head on the CPU (the model a CPU worker already holds, else a
    4-thread copy): OpenVINO GenAI does not report the language it picked."""
    fw = next((b for b in workers if isinstance(b, Faster)), None)
    if fw: m = fw.pipe.model
    else:
        from faster_whisper import WhisperModel
        try: m = WhisperModel(model, device='cpu', compute_type='int8', cpu_threads=min(4, os.cpu_count() or 4), local_files_only=True)
        except Exception: m = WhisperModel(model, device='cpu', compute_type='int8', cpu_threads=min(4, os.cpu_count() or 4))
    lang, prob, _ = m.detect_language(audio[:int(180 * SR)], vad_filter=True, language_detection_segments=2)
    return lang, float(prob)


def _why(ex):
    return (str(ex).splitlines() or [type(ex).__name__])[0][:200]


class Remote:
    """A backend in a process of its own. OpenVINO GenAI keeps the GIL while it decodes, so two devices driven from
    threads of one process took turns (measured: iGPU + NPU at once x3.3 real time, the iGPU alone x5.8)."""
    def __init__(self, name, model, threads=0):
        self.name, self.model, self.threads = name, model, threads

    def load(self):
        import multiprocessing as mp
        ctx = mp.get_context('spawn'); self.conn, child = ctx.Pipe()
        self.proc = ctx.Process(target=_serve, args=(child, self.name, self.model, self.threads), daemon=True)
        self.proc.start(); child.close()
        r = self.conn.recv()
        if r[0] == 'error': self.close(); raise RuntimeError(r[1])
        return self

    def run(self, audio, lang):
        self.conn.send((audio, lang, BEAM)); r = self.conn.recv()          # EOFError when the process died
        if r[0] == 'error': raise RuntimeError(r[1])
        return r[1]

    def close(self):
        try: self.conn.send(None); self.proc.join(5)
        except Exception: pass
        if self.proc.is_alive(): self.proc.kill()


def _serve(conn, name, model, threads):
    """the worker process of a Remote backend: load it, then decode pieces until told to stop"""
    global BEAM
    os.dup2(2, 1)                                  # stdout carries the parent's JSON events: library chatter goes to stderr
    try: b = make(name, model, threads).load()
    except Exception as ex: conn.send(('error', _why(ex))); return
    conn.send(('ready',))
    while True:
        m = conn.recv()
        if m is None: return
        audio, lang, BEAM = m
        try: conn.send(('ok', b.run(audio, lang)))
        except Exception as ex: conn.send(('error', _why(ex)))


def make(name, model, threads=0, process=False):
    """process: run it in a process of its own (several workers at once)"""
    if process: return Remote(name, model, threads)
    if name in ('cpu', 'cuda'): return Faster(name, model, threads)
    if name.startswith('ov-'): return OpenVINO(name, model)
    if name == 'mlx': return MLX(name, model)
    raise ValueError(f'unknown transcription backend {name}')


def available():
    """Backends whose package and device are present (cheap checks; whether they really work is measured)."""
    out = []
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() > 0: out.append('cuda')
    except Exception: pass
    try:
        import openvino as ov, openvino_genai  # noqa: F401
        devs = ov.Core().available_devices
        out += [f'ov-{d.lower()}' for d in ('GPU', 'NPU') if any(x.startswith(d) for x in devs)] + ['ov-cpu']
    except Exception: pass
    if platform.system() == 'Darwin' and platform.machine() == 'arm64':
        try: import mlx_whisper  # noqa: F401
        except Exception: pass
        else: out.append('mlx')
    return out + ['cpu']


# ---------- the work ----------
def transcribe(audio, lang=None, model='small', plan=None, log=print, on_piece=None):
    """Word-timed transcript of 16 kHz float audio.

    plan: backends that work at the same time, e.g. [{'backend': 'ov-gpu'}, {'backend': 'cpu', 'threads': 6}]
          (from studio.hw; default: the CPU). A backend that fails to load or to decode is dropped and its piece goes
          to the others; when none is left the CPU takes over, so a transcript always comes back.
    on_piece(segments, done_s, total_s): called in time order as soon as every piece up to `done_s` is finished.
    Returns ({language, prob, model, backends, segments}, words)."""
    dur = len(audio) / SR; parts = pieces(audio); plan = list(plan or [{'backend': 'cpu'}])
    results, state = {}, {'lang': lang, 'prob': 1.0 if lang else 0.0, 'emitted': 0}
    lock = threading.Condition(); todo = queue.Queue(); used = []
    def emit_ready():
        while state['emitted'] in results:
            k = state['emitted']; state['emitted'] += 1
            if on_piece: on_piece(results[k], parts[k][1] / SR, dur)
    def work(b):
        while True:
            try: k = todo.get_nowait()
            except queue.Empty: return True
            a, z = parts[k]
            try:
                segs, lg, pr = b.run(audio[a:z], state['lang'])
            except Exception as ex:
                todo.put(k); log(f'  transcription on {b.name} failed ({str(ex).splitlines()[0][:100] if str(ex) else type(ex).__name__}) - dropping it')
                return False
            off = a / SR
            for s in segs:
                s['s'] = round(s['s'] + off, 2); s['e'] = round(s['e'] + off, 2)
                for w in s['words']: w['s'] = round(w['s'] + off, 2); w['e'] = round(w['e'] + off, 2)
            with lock:
                if not state['lang'] and lg: state['lang'], state['prob'] = lg, float(pr or 0)
                results[k] = segs; emit_ready()
    remote = len(plan) > 1                         # several workers: each in a process of its own (see Remote)
    loaded = []
    def load(spec, remote=False):
        b = make(spec['backend'], model, spec.get('threads', 0), process=remote); t = time.perf_counter(); b.load(); loaded.append(b)
        log(f"  transcriber {b.name}{' x' + str(spec['threads']) + ' threads' if spec.get('threads') else ''} ready ({time.perf_counter() - t:.1f}s)")
        return b
    def detect(ws):
        t = time.perf_counter()
        try:
            state['lang'], state['prob'] = detect_language(audio, model, ws)
            log(f"  language {state['lang']} ({state['prob']:.2f}, {time.perf_counter() - t:.1f}s)")
        except Exception as ex:                                             # no speech at all, or no CPU model: per window
            log(f'  language not detected up front ({(str(ex).splitlines() or [type(ex).__name__])[0][:80]})')
    # every backend loads at once (a GPU / NPU load can take seconds to minutes) and, without a CPU worker whose model
    # can tell the language, the language is found meanwhile
    slots = [None] * len(plan)
    def load_at(i, spec):
        try: slots[i] = load(spec, remote)
        except Exception as ex: log(f"  transcriber {spec['backend']} unusable ({str(ex).splitlines()[0][:100] if str(ex) else type(ex).__name__})")
    ths = [threading.Thread(target=load_at, args=(i, s), daemon=True) for i, s in enumerate(plan)]
    own = not state['lang'] and (remote or not any(s['backend'] == 'cpu' for s in plan))
    if own: ths.append(threading.Thread(target=detect, args=([],), daemon=True))
    for t in ths: t.start()
    for t in ths: t.join()
    workers = [b for b in slots if b]; used = [s for s, b in zip(plan, slots) if b]
    if not state['lang'] and not own: detect(workers)
    for k in range(len(parts)): todo.put(k)
    while not todo.empty():
        if not workers:                                                     # every planned backend failed: the CPU
            spec = {'backend': 'cpu'}; workers = [load(spec)]; used.append(spec)
        ok = [True] * len(workers)
        ths = [threading.Thread(target=lambda i=i, b=b: ok.__setitem__(i, work(b)), daemon=True) for i, b in enumerate(workers)]
        for t in ths: t.start()
        for t in ths: t.join()
        workers = [b for b, good in zip(workers, ok) if good]
    for b in loaded:
        if isinstance(b, Remote): b.close()
    segments = [s for k in sorted(results) for s in results[k]]
    words = sorted((w for s in segments for w in s['words']), key=lambda w: w['s'])
    return {'language': state['lang'], 'prob': round(state['prob'], 3), 'model': model,
            'backends': [s['backend'] + (f"x{s['threads']}" if s.get('threads') else '') for s in used],
            'segments': [{k: s[k] for k in ('s', 'e', 'text')} for s in segments]}, words


def main():
    global BEAM
    from .common import emit, json_cli
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('input'); ap.add_argument('--out'); ap.add_argument('--lang'); ap.add_argument('--model', default='small')
    ap.add_argument('--beam', type=int, default=BEAM, help='decoding beam (1: greedy)')
    ap.add_argument('--backend', default='auto',
                    help='auto (the plan studio.hw measured), a backend, or several at once: ov-npu+ov-gpu, ov-gpu+cpux6 (x = CPU threads)')
    a = ap.parse_args(); t0 = time.perf_counter(); BEAM = a.beam
    audio = read_audio(a.input); dur = len(audio) / SR
    if a.backend == 'auto':
        from . import hw
        plan = hw.transcriber(audio, model=a.model, log=print)
    else:
        plan = [re.match(r'^(.*?)(?:x(\d+))?$', b).groups() for b in a.backend.split('+')]
        plan = [{'backend': n, **({'threads': int(t)} if t else {})} for n, t in plan]
    def piece(segs, done, total):
        emit('progress', stage='transcribe', done=round(done, 1), total=round(total, 1), msg=f'transcribing {done:.0f}s / {total:.0f}s')
        print(f'  {done:6.1f}s / {total:.1f}s  ({time.perf_counter() - t0:.1f}s)', flush=True)
    tr, words = transcribe(audio, a.lang, a.model, plan, log=print, on_piece=piece)
    el = time.perf_counter() - t0
    print(f"{len(words)} words, language {tr['language']}, {dur:.1f}s of audio in {el:.1f}s (x{dur / max(el, 1e-3):.1f} real time) on {', '.join(tr['backends'])}")
    if a.out: Path(a.out).write_text(json.dumps(words, ensure_ascii=False), encoding='utf-8')
    emit('result', ok=True, words=len(words), language=tr['language'], seconds=round(el, 2), backends=tr['backends'], out=a.out)


if __name__ == '__main__':
    from .common import run_cli
    run_cli(main)
