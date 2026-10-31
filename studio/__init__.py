"""reel-studio engine:  python -m studio <command> ..."""
import multiprocessing as _mp
import os as _os
import sys as _sys

# Worker pools start with "spawn" on every system: the Windows default the engine is built and tested with. On Linux
# the default "fork" copies a renderer that already runs ONNX Runtime / OpenCV / BLAS threads, and a child can inherit
# a lock held by one of them and wait forever (seen in the container: still renders stuck in a futex wait, 0% CPU).
# RS_MP_START=forkserver|fork overrides it.
if _sys.platform != 'win32':
    try: _mp.set_start_method(_os.environ.get('RS_MP_START', 'spawn'), force=True)
    except (RuntimeError, ValueError): pass
else:
    # Pillow's text shaping (libraqm) loads FriBiDi by its bare name; a venv's python.exe only launches the base
    # interpreter, so a fribidi-0.dll placed in the venv is never found. Loaded here by its full path first, Pillow then
    # finds it already in the process (setup_env.py puts it in the venv's Scripts folder).
    for _d in (_os.path.dirname(_sys.executable), _os.path.join(_sys.prefix, 'Scripts')):
        _f = _os.path.join(_d, 'fribidi-0.dll')
        if _os.path.exists(_f):
            try:
                import ctypes as _ct
                _ct.CDLL(_f)
            except OSError:
                pass
            break
