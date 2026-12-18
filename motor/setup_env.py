"""Set up Reel Studio on any machine - one command, the only wait:   python setup_env.py

  1. checks Python 3.10+ and ffmpeg
  2. creates .venv and installs the Python requirements, plus the ONNX Runtime build that can use this machine's GPU:
       Windows -> onnxruntime-directml   (any DirectX 12 GPU: NVIDIA, AMD, Intel; falls back to CPU)
       Linux   -> onnxruntime-gpu if an NVIDIA driver is present (CUDA), else onnxruntime
       macOS   -> onnxruntime            (CoreML provider included)
     and the optional transcription backends: openvino-genai (x86-64 Windows / Linux: Intel GPU, NPU), mlx-whisper
     (Apple silicon). Which one transcribes is measured on the first video of 30 s or more (python -m studio.hw)
  3. downloads and verifies every model in models.json (resumable, sha256-checked)
  4. fonts for every script: the fallback fonts (Noto Sans / Serif / Mono, Arabic, Hebrew, Devanagari, Thai, emoji at
     three weights; Chinese, Japanese, Korean at 900; ~33 MB, OFL) into vendor/fonts/cache, and a check that Pillow can
     shape text (libraqm + FriBiDi): where it cannot, the fix for this system is printed and complex scripts are drawn
     unshaped (python -m studio doctor keeps reporting it)
  5. downloads the music library
  6. installs the server and web editor dependencies (pnpm, or npm) and builds the editor
  7. measures the machine (python -m studio.hw): render workers, best working encoder, matting speed per provider
  8. runs `python -m studio doctor`

Options: --all-models (also optional models)  --no-node  --no-music  --no-fonts  --skip-hw
Re-running is safe and fast: finished steps are skipped or verified.
"""
import argparse, os, platform, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / '.venv'
PY = VENV / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')


def step(n, title): print(f'\n[{n}/8] {title}', flush=True)


def onnx_package():
    sysname = platform.system()
    if sysname == 'Windows': return 'onnxruntime-directml'
    if sysname == 'Linux' and shutil.which('nvidia-smi'): return 'onnxruntime-gpu'
    return 'onnxruntime'


def speech_packages():
    """Optional transcription backends worth installing here (studio.hw measures whether they beat the CPU):
    OpenVINO GenAI on x86-64 Windows / Linux (Intel GPU, NPU and CPU), mlx-whisper on Apple silicon."""
    sysname, machine = platform.system(), platform.machine().lower()
    if sysname in ('Windows', 'Linux') and machine in ('amd64', 'x86_64'): return ['openvino-genai']
    if sysname == 'Darwin' and machine == 'arm64': return ['mlx-whisper']
    return []


def node_install(folder, build=False):
    if not (folder / 'package.json').exists(): return
    pm = 'pnpm' if shutil.which('pnpm') else 'npm' if shutil.which('npm') else None
    if not pm: print('  Node.js not found - install Node 20+ (https://nodejs.org) and re-run to get the editor'); return
    lock = (folder / 'pnpm-lock.yaml').exists()
    args = [pm, 'install'] + (['--frozen-lockfile'] if lock and pm == 'pnpm' else [])
    print(f'  {folder.name}: {" ".join(args)}'); subprocess.run(args, cwd=folder, check=True, shell=os.name == 'nt')
    if build: subprocess.run([pm, 'run', 'build'], cwd=folder, check=True, shell=os.name == 'nt')



# FriBiDi for Windows (Pillow's libraqm loads it at run time; Windows has no package manager that provides it): the
# conda-forge build, pinned and verified, unpacked into the venv's Scripts folder (studio/__init__.py preloads it).
# LGPL-2.1-or-later, loaded dynamically, never committed.
FRIBIDI_WIN = ('https://conda.anaconda.org/conda-forge/win-64/fribidi-1.0.18-hfd05255_0.conda',
               'beb4dad871f0e1fcfb088698ec08898bca9f4b0b385053aafafe4eee352654b5')


def fetch_fribidi_windows():
    import hashlib, tempfile, urllib.request, zipfile
    dst = VENV / 'Scripts' / 'fribidi-0.dll'
    if dst.exists(): return True
    tar = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32' / 'tar.exe'   # bsdtar: reads zstd
    if not tar.exists(): return False
    try:
        with tempfile.TemporaryDirectory() as d:
            d = Path(d); pkg = d / 'fribidi.conda'
            urllib.request.urlretrieve(FRIBIDI_WIN[0], pkg)
            if hashlib.sha256(pkg.read_bytes()).hexdigest() != FRIBIDI_WIN[1]: print('  fribidi: checksum mismatch'); return False
            with zipfile.ZipFile(pkg) as z:
                inner = next(n for n in z.namelist() if n.startswith('pkg-') and n.endswith('.tar.zst'))
                (d / 'pkg.tar.zst').write_bytes(z.read(inner))
            (d / 'x').mkdir()
            subprocess.run([str(tar), '-xf', str(d / 'pkg.tar.zst'), '-C', str(d / 'x')], check=True, capture_output=True)
            shutil.copy2(d / 'x' / 'Library' / 'bin' / 'fribidi-0.dll', dst)
        print('  text shaping: FriBiDi installed for Windows (conda-forge 1.0.18)')
        return True
    except Exception as e:
        print(f'  fribidi: {e}'); return False

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--all-models', action='store_true'); ap.add_argument('--no-node', action='store_true')
    ap.add_argument('--no-music', action='store_true'); ap.add_argument('--skip-hw', action='store_true')
    ap.add_argument('--no-fonts', action='store_true')
    a = ap.parse_args()

    step(1, 'checking Python and ffmpeg')
    if sys.version_info < (3, 10): sys.exit('Python 3.10+ is required')
    if not shutil.which('ffmpeg'):
        sys.exit('ffmpeg not found on PATH (Windows: winget install ffmpeg, macOS: brew install ffmpeg, Linux: apt install ffmpeg)')
    print(f'  Python {sys.version.split()[0]}, ffmpeg {shutil.which("ffmpeg")}')

    step(2, 'Python environment')
    if not PY.exists(): print('  creating .venv'); subprocess.run([sys.executable, '-m', 'venv', str(VENV)], check=True)
    pip = [str(PY), '-m', 'pip', 'install', '-q']
    subprocess.run(pip + ['--upgrade', 'pip'], check=True)
    subprocess.run(pip + ['-r', str(ROOT / 'requirements.txt')], check=True)
    # faster-whisper pulls the CPU-only `onnxruntime`; the GPU builds share its module folder, so removing one can
    # delete files of the other. Install the right build, drop the others, then force-reinstall it to repair the folder.
    pkg = onnx_package(); others = {'onnxruntime', 'onnxruntime-directml', 'onnxruntime-gpu'} - {pkg}
    print(f'  installing {pkg}'); subprocess.run(pip + [pkg], check=True)
    subprocess.run([str(PY), '-m', 'pip', 'uninstall', '-y', '-q', *others], check=False)
    subprocess.run(pip + ['--force-reinstall', '--no-deps', pkg], check=True)
    chk = subprocess.run([str(PY), '-c', 'import onnxruntime as o; print(",".join(o.get_available_providers()))'], capture_output=True, text=True)
    print(f'  onnx providers: {chk.stdout.strip() or chk.stderr.strip()[-200:]}')
    for extra in speech_packages():            # optional: the CPU transcribes without them
        print(f'  installing {extra} (transcription on this machine\'s GPU / NPU)')
        if subprocess.run(pip + [extra], check=False).returncode: print(f'  {extra} could not be installed - transcription stays on the CPU')

    step(3, 'models (models.json)')
    subprocess.run([str(PY), str(ROOT / 'tools' / 'fetch_models.py')] + (['--all'] if a.all_models else []), check=True)

    step(4, 'fonts for every script')
    if not a.no_fonts:
        if subprocess.run([str(PY), '-m', 'studio.fonts', 'setup'], cwd=ROOT, check=False).returncode:
            print('  some fallback fonts could not be fetched now: they download on first use')
    chk = subprocess.run([str(PY), '-c', 'import studio; from PIL import features; print(int(features.check("raqm")))'], cwd=ROOT, capture_output=True, text=True)
    if chk.stdout.strip() != '1' and sys.platform == 'win32' and fetch_fribidi_windows():
        chk = subprocess.run([str(PY), '-c', 'import studio; from PIL import features; print(int(features.check("raqm")))'], cwd=ROOT, capture_output=True, text=True)
    if chk.stdout.strip() != '1':
        if sys.platform.startswith('linux') and shutil.which('apt-get') and os.geteuid() == 0:
            subprocess.run(['apt-get', 'install', '-y', '-q', 'libfribidi0'], check=False)
        else:
            print('  text shaping is not available: Arabic, Hebrew, Indic and Thai text would be drawn unshaped. Fix: '
                  + {'linux': 'sudo apt install libfribidi0 (or your distribution\'s fribidi package)', 'darwin': 'brew install fribidi'}.get(
                      sys.platform, 'see python -m studio doctor'))

    step(5, 'music library')
    if not a.no_music: subprocess.run([str(PY), str(ROOT / 'tools' / 'fetch_music.py')], check=False)

    step(6, 'server and web editor')
    if not a.no_node:
        node_install(ROOT / 'server'); node_install(ROOT / 'web', build=True)

    step(7, 'measuring this machine')
    if not a.skip_hw: subprocess.run([str(PY), '-m', 'studio.hw', '--force'], cwd=ROOT, check=True)

    step(8, 'doctor')
    subprocess.run([str(PY), '-m', 'studio', 'doctor'], cwd=ROOT, check=False)
    print(f'\nready.  engine: "{PY}" -m studio ...   editor: see README')


if __name__ == '__main__':
    main()
