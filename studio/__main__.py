"""reel-studio - one entry point.  python -m studio <command> ...

Commands (each also works on its own: python -m studio.<command> --help)
  doctor                      check this machine: ffmpeg, Python packages, GPU providers, models, hardware profile
  analyze  <video>            transcript, shots, dead air, contact sheets          -> <video>.studio/analysis.json
  cut      <video> <edl> <out>    remove dead air, CFR 30, voice chain + timeline
  render   <cut> <plan> <out>     effects + colour + sound design + music + master (or --still t1,t2 for checks)
  master   <video> <out>      loud, clean, never-over-0-dB audio for any video (--target loud|social|reference)
  voice    <in> <out>         voice clean-up only: neural denoise, EQ, de-ess, leveler (presets: natural|broadcast|warm|bright)
  music    rank <folder>      score tracks for a voice-over;  music arrange <track> <out.wav> --duration --hit
  sfx      --demo out.wav     audition the synthesised effect sounds
  sound    build|check|reel|veto|mix|pack ...   the sound bank, scene events, thinning, private sound packs
  soundtrack <cut> <plan> <dir>  the editor's live music + sound design stem (same chain as the export; --serve, --parity)
  track    <video>            person matte + face (normally automatic during render)
  hw       [--force]          measure this machine (workers, encoder, matting speed)
  thumbs   [--sample <cut>]   looping previews of every effect for the editor (cached per machine, incremental)
  reference <file> <out_dir>  understand a reference video / image: shots, transitions, pacing, palette, audio, structure

Typical edit:  analyze -> write edl.json -> cut -> write plan.json -> render --still -> render
"""
import importlib, os, shutil, subprocess, sys

COMMANDS = ['analyze', 'cut', 'render', 'export', 'catalog', 'master', 'voice', 'music', 'sfx', 'sound', 'soundtrack', 'track', 'hw', 'doctor', 'preview_assets', 'thumbs', 'reference']


def doctor():
    from .common import emit, json_cli
    as_json = json_cli(); ok = True; checks = []
    def line(good, what, hint=''):
        nonlocal ok; ok &= good; checks.append({'ok': bool(good), 'what': what, 'hint': hint if not good else ''})
        print(f"  [{'ok' if good else '!!'}] {what}" + (f'  ->  {hint}' if hint and not good else ''))
    print('reel-studio doctor')
    line(sys.version_info >= (3, 10), f'Python {sys.version.split()[0]}', 'needs 3.10+')
    ff = shutil.which('ffmpeg'); line(bool(ff), f'ffmpeg {ff or "missing"}', 'install ffmpeg and add it to PATH')
    for mod in ('numpy', 'cv2', 'PIL', 'faster_whisper', 'onnxruntime', 'mediapipe'):
        try: importlib.import_module(mod); line(True, f'python package {mod}')
        except Exception: line(mod in ('mediapipe',), f'python package {mod} missing', 'run: python setup_env.py')
    try:
        import onnxruntime as ort; prov = ort.get_available_providers()
        line(True, 'ONNX providers: ' + ', '.join(p.replace('ExecutionProvider', '') for p in prov))
    except Exception: pass
    import importlib.util as _ilu, json as _j
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    spec = _ilu.spec_from_file_location("fetch_models", os.path.join(root, "tools", "fetch_models.py"))
    fm = _ilu.module_from_spec(spec); spec.loader.exec_module(fm)
    for name, m in _j.load(open(os.path.join(root, 'models.json'), encoding='utf-8'))['models'].items():
        if m.get('required', True): line(fm.installed(m), f"model {name} ({m.get('licence')})", 'run: python tools/fetch_models.py')
    from .hw import CACHE
    line(CACHE.exists(), f'hardware profile {CACHE.name}', 'run: python -m studio hw')
    if CACHE.exists():
        import json; p = json.loads(CACHE.read_text())
        print(f"      workers {p['workers']}, encoder {p['encoder']}, matting "
              + (', '.join(f"{o['provider'].replace('ExecutionProvider', '')} {o['ms']} ms" for o in p.get('onnx', [])) or 'mediapipe'))
        from .transcribe import available
        tr = p.get('transcribe') or {}
        plan = ' + '.join(x['backend'] + (f" x{x['threads']}" if x.get('threads') else '') for x in tr.get('plan', []))
        print(f"      transcription {plan + ' (measured ' + tr.get('at', '') + ')' if plan else 'not measured yet (the first video of 30 s or more does it)'}"
              f"; backends here: {', '.join(available())}")
    print('ready.' if ok else 'fix the [!!] lines above.')
    emit('result', ok=ok, checks=checks)


def main():
    if len(sys.argv) < 2 or sys.argv[1] in ('-h', '--help', 'help') or sys.argv[1] not in COMMANDS:
        print(__doc__); sys.exit(0 if len(sys.argv) < 2 or sys.argv[1] in ('-h', '--help', 'help') else 2)
    cmd = sys.argv.pop(1)
    if cmd == 'doctor': return doctor()
    # own process, so worker pools can pickle the module's functions (runpy would make them __main__.*)
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    sys.exit(subprocess.call([sys.executable, '-m', f'studio.{cmd}', *sys.argv[1:]], cwd=root))


if __name__ == '__main__':
    main()
