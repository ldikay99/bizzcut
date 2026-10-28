"""Set up reel-studio on any machine:  python setup_env.py

1. creates .venv next to this file
2. installs the requirements plus the ONNX Runtime build that can use this machine's GPU:
     Windows -> onnxruntime-directml   (any DirectX 12 GPU: NVIDIA, AMD, Intel; falls back to CPU)
     Linux   -> onnxruntime-gpu if an NVIDIA driver is present (CUDA), else onnxruntime
     macOS   -> onnxruntime            (CoreML provider included)
3. downloads the matting model if missing
4. measures the machine once (python -m studio.hw): render workers, best working encoder, matting speed per provider
Needs Python 3.10+ and ffmpeg on PATH.
"""
import os, platform, shutil, subprocess, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / '.venv'
PY = VENV / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
RVM_URL = 'https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx'
RVM = ROOT / 'vendor' / 'models' / 'rvm_mobilenetv3.onnx'


def onnx_package():
    sysname = platform.system()
    if sysname == 'Windows': return 'onnxruntime-directml'
    if sysname == 'Linux' and shutil.which('nvidia-smi'): return 'onnxruntime-gpu'
    return 'onnxruntime'


def main():
    if not shutil.which('ffmpeg'): sys.exit('ffmpeg not found on PATH (Windows: winget install ffmpeg, macOS: brew install ffmpeg, Linux: apt install ffmpeg)')
    if not PY.exists():
        print('creating .venv'); subprocess.run([sys.executable, '-m', 'venv', str(VENV)], check=True)
    pip = [str(PY), '-m', 'pip', 'install', '-q']
    subprocess.run(pip + ['--upgrade', 'pip'], check=True)
    subprocess.run(pip + ['-r', str(ROOT / 'requirements.txt')], check=True)
    pkg = onnx_package(); others = {'onnxruntime', 'onnxruntime-directml', 'onnxruntime-gpu'} - {pkg}
    subprocess.run([str(PY), '-m', 'pip', 'uninstall', '-y', '-q', *others], check=False)   # they share one module name
    print('installing', pkg); subprocess.run(pip + [pkg], check=True)
    if not RVM.exists():
        print('downloading matting model'); RVM.parent.mkdir(parents=True, exist_ok=True); urllib.request.urlretrieve(RVM_URL, RVM)
    subprocess.run([str(PY), str(ROOT / "tools" / "fetch_music.py")], check=False)
    subprocess.run([str(PY), '-c', 'from studio.voice_dfn import ensure_model; ensure_model()'], cwd=ROOT, check=False)   # voice denoise model
    subprocess.run([str(PY), '-m', 'studio.hw', '--force'], cwd=ROOT, check=True)
    print(f'\nready. run tools with: "{PY}" -m studio.<analyze|cut|track|render> ...')


if __name__ == '__main__':
    main()
