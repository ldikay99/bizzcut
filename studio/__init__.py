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
