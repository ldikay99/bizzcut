"""Install every model listed in models.json:  python tools/fetch_models.py [--all] [--group voice] [--check]

Resumable downloads (HTTP Range, a .part file survives interruptions), 3 retries, sha256 verification, archive
extraction with per-file hashes, and one-time post-processing steps. Re-running is instant when everything is
already in place. --check only verifies what is installed. --all also installs optional models.
"""
import argparse, hashlib, importlib, io, json, sys, tarfile, time, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / 'vendor' / 'models'
UA = {'User-Agent': 'reel-studio-setup'}


def sha256(path, chunk=1 << 20):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(chunk), b''): h.update(b)
    return h.hexdigest()


def _fmt(n): return f'{n / 1e6:.1f} MB'


def download(url, dst, expect_bytes=None, retries=3):
    """Resumable download into dst (via dst.part)."""
    part = dst.with_name(dst.name + '.part')
    for attempt in range(1, retries + 1):
        have = part.stat().st_size if part.exists() else 0
        req = urllib.request.Request(url, headers={**UA, **({'Range': f'bytes={have}-'} if have else {})})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                if have and r.status != 206: have = 0                         # server ignored Range: start over
                total = (int(r.headers.get('Content-Length', 0)) + have) or expect_bytes or 0
                t0 = time.time(); last = 0
                with open(part, 'ab' if have else 'wb') as f:
                    while True:
                        b = r.read(1 << 20)
                        if not b: break
                        f.write(b); have += len(b)
                        if time.time() - last > 0.5 or have == total:
                            last = time.time(); speed = have / max(time.time() - t0, 1e-3)
                            pct = f'{have / total * 100:5.1f}%' if total else ''
                            print(f'\r    {pct} {_fmt(have)}' + (f' of {_fmt(total)}' if total else '') + f'  {_fmt(speed)}/s   ', end='', flush=True)
            print()
            part.replace(dst); return dst
        except Exception as ex:
            print(f'\n    attempt {attempt} failed: {ex}')
            if attempt == retries: raise
            time.sleep(2 * attempt)


def installed(spec):
    """True when the model's files exist with the right hashes."""
    if 'extract' in spec:
        folder = MODELS / spec['folder']
        return all((folder / f).exists() and (folder / f).stat().st_size == n and sha256(folder / f) == h for f, (h, n) in spec['extract'].items())
    p = MODELS / spec['file']
    return p.exists() and p.stat().st_size == spec.get('bytes', p.stat().st_size) and (not spec.get('sha256') or sha256(p) == spec['sha256'])


def install(name, spec):
    MODELS.mkdir(parents=True, exist_ok=True)
    if 'extract' in spec:
        folder = MODELS / spec['folder']; folder.mkdir(exist_ok=True)
        arc = MODELS / (spec['folder'] + '.download')
        download(spec['url'], arc)
        data = arc.read_bytes(); want = spec['extract']
        if spec['url'].endswith(('.tar.gz', '.tgz', '.tar')):
            with tarfile.open(fileobj=io.BytesIO(data)) as t:
                for m in t.getmembers():
                    base = Path(m.name).name
                    if m.isfile() and base in want: (folder / base).write_bytes(t.extractfile(m).read())
        else:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                for m in z.namelist():
                    if Path(m).name in want: (folder / Path(m).name).write_bytes(z.read(m))
        arc.unlink()
    else:
        (MODELS / spec['file']).parent.mkdir(parents=True, exist_ok=True)      # models made of several files share a folder
        download(spec['url'], MODELS / spec['file'], spec.get('bytes'))
    if not installed(spec): raise RuntimeError(f'{name}: checksum mismatch after download')
    if spec.get('post'):
        mod, fn = spec['post'].split(':'); sys.path.insert(0, str(ROOT))
        getattr(importlib.import_module(mod), fn)(name); print(f'    post-processed ({spec["post"]})')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--all', action='store_true'); ap.add_argument('--group'); ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    specs = json.loads((ROOT / 'models.json').read_text(encoding='utf-8'))['models']
    todo = {n: s for n, s in specs.items() if (a.all or s.get('required', True)) and (not a.group or s.get('group') == a.group)}
    need = sum(s.get('bytes', 0) or sum(v[1] for v in s.get('extract', {}).values()) for n, s in todo.items() if not installed(s))
    print(f'models: {len(todo)} selected' + (f', {_fmt(need)} to download' if need else ', all installed'))
    bad = []
    for name, spec in todo.items():
        ok = installed(spec)
        tag = f"{name} ({spec.get('licence', '?')}, {spec.get('group')})"
        if ok: print(f'  [ok] {tag}'); continue
        if a.check or spec.get('committed'):
            print(f'  [!!] {tag} missing or corrupted'); bad.append(name); continue
        print(f'  [..] {tag}  {spec.get("desc", "")}')
        try: install(name, spec); print(f'  [ok] {name}')
        except Exception as ex: print(f'  [!!] {name}: {ex}'); bad.append(name)
    if bad: print('failed: ' + ', '.join(bad)); sys.exit(1)
    print('models ready.')


if __name__ == '__main__':
    main()
