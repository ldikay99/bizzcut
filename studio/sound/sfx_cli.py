"""python -m studio sound sfx <op> ...   (add --json for a JSON `result` event)

  moments --project <dir.studio> --plan <plan.json>                    the edit's moments and what already sounds there
  place   --project <dir.studio> --plan <plan.json> [--density minimal|balanced|rich] [--pack <library>]
          [--family <ui family>] [--ui-source bank|set] [--duck-db 4] [--max-per-10s N] [--skip <clip id> ...]
                                                                       cues for plan.audio.sounds + every decision
  verify  --project <dir.studio> --plan <plan.json> [--pack <library>] [--cut <cut.mp4>]
                                                                       sync (frames), true peak, loudness, pace
  library import --project <dir.studio> --pack <name> (--src <file> ... | --list <file of paths>)
  library index  --project <dir.studio> --pack <name>
  library search --project <dir.studio> --pack <name> [--query "..."] [--role r] [--event e] [--min-dur s]
                 [--max-dur s] [--target-dur s] [--limit n]
  uiset list [--family f] [--category c] | uiset verify
The plan file is the version being edited (the server writes it); the project folder gives the cut's frame rate,
duration and cut points (cut.timeline.json) and the words in edit time (words_out.json).
"""
import argparse, json, sys, time
from pathlib import Path

from ..common import emit, log


def _read(p, default=None):
    try: return json.loads(Path(p).read_text(encoding='utf-8'))
    except (OSError, ValueError, TypeError): return default


def _context(project):
    d = Path(project)
    tl = _read(d / 'cut.timeline.json', {}) or {}
    words = _read(d / 'words_out.json', None)
    if isinstance(words, dict): words = words.get('words')
    return {'fps': float(tl.get('fps') or 30.0), 'duration': tl.get('duration'), 'cuts': tl.get('cuts') or [], 'words': words or []}


def _pack(project, name):
    if not name: return None
    from . import packs as P
    return P.load(project, name)


def main(argv):
    if not argv or argv[0] in ('-h', '--help', 'help'):
        print(__doc__); return 0
    op, rest = argv[0], argv[1:]
    try:
        if op in ('moments', 'place', 'verify'):
            ap = argparse.ArgumentParser(prog=f'python -m studio sound sfx {op}')
            ap.add_argument('--project', required=True); ap.add_argument('--plan', required=True)
            ap.add_argument('--density', default='balanced'); ap.add_argument('--pack'); ap.add_argument('--family')
            ap.add_argument('--ui-source', default='bank'); ap.add_argument('--duck-db', type=float, default=4.0)
            ap.add_argument('--max-per-10s', type=int); ap.add_argument('--skip', nargs='*', default=[]); ap.add_argument('--cut')
            o = ap.parse_args(rest)
            plan = _read(o.plan)
            if not isinstance(plan, dict): raise ValueError('the plan file is not a plan (JSON object with "effects")')
            ctx = _context(o.project); t0 = time.perf_counter()
            dur = ctx['duration'] or max([float(c.get('end', 0) or 0) for c in plan.get('effects', [])] + [1.0])
            if op == 'moments':
                from .sfx_moments import moments
                ms, summary = moments(plan, ctx['fps'], dur, ctx['cuts'], ctx['words'])
                r = {'moments': ms, 'summary': summary}
            elif op == 'place':
                from .sfx_place import place
                cues, rep = place(plan, ctx['fps'], dur, ctx['cuts'], ctx['words'], density=o.density, project=o.project, pack=o.pack,
                                  family=o.family, ui_source=o.ui_source, duck_db=o.duck_db, max_per_10s=o.max_per_10s, skip=set(o.skip))
                r = {'cues': cues, 'report': rep}
            else:
                from .sfx_verify import verify
                cut = o.cut or str(Path(o.project) / 'cut.mp4')
                r = verify(plan, dur, ctx['fps'], pack=_pack(o.project, o.pack or plan.get('sound_pack')), voice_file=cut, words=ctx['words'])
            r['seconds'] = round(time.perf_counter() - t0, 3)
            log(f'sfx {op}: {r["seconds"]} s'); good = r.pop('ok', True); emit('result', ok=good, **r); return 0
        if op == 'library':
            from . import packs as P, sfx_library as L
            sub = rest[0] if rest else ''
            ap = argparse.ArgumentParser(prog='python -m studio sound sfx library')
            ap.add_argument('sub', choices=['import', 'index', 'search']); ap.add_argument('--project', required=True); ap.add_argument('--pack', required=True)
            ap.add_argument('--src', action='append', default=[]); ap.add_argument('--list'); ap.add_argument('--query', default='')
            ap.add_argument('--role'); ap.add_argument('--event'); ap.add_argument('--min-dur', type=float); ap.add_argument('--max-dur', type=float)
            ap.add_argument('--target-dur', type=float); ap.add_argument('--limit', type=int, default=12)
            o = ap.parse_args(rest)
            try:
                if sub == 'import':
                    files = list(o.src)
                    if o.list: files += [x.strip() for x in Path(o.list).read_text(encoding='utf-8').splitlines() if x.strip()]
                    if not files: raise P.PackError('import needs --src or --list')
                    t0 = time.perf_counter(); r = L.import_files(o.project, o.pack, files, log=log); r['seconds'] = round(time.perf_counter() - t0, 2)
                elif sub == 'index': r = L.reindex(o.project, o.pack)
                else: r = L.search(o.project, o.pack, o.query, o.role, o.event, o.min_dur, o.max_dur, o.target_dur, o.limit)
            except P.PackError as ex:
                emit('error', msg=str(ex)); log('error:', ex); return 2
            emit('result', ok=True, **r); return 0
        if op == 'uiset':
            from . import uiset
            ap = argparse.ArgumentParser(prog='python -m studio sound sfx uiset')
            ap.add_argument('sub', choices=['list', 'verify']); ap.add_argument('--family'); ap.add_argument('--category')
            o = ap.parse_args(rest)
            r = uiset.listing(o.family, o.category) if o.sub == 'list' else uiset.verify()
            emit('result', ok=r.get('ok', True), **r); return 0 if r.get('ok', True) else 1
    except (ValueError, OSError) as ex:
        emit('error', msg=str(ex)); log('error:', ex); return 2
    print(__doc__); return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]) or 0)
