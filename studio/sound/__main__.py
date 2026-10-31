"""Reel Studio sound engine: the bank, semantic events, thinning, mix and quality checks.

    python -m studio sound build [type ...]            (re)render the bank from code into studio/sound/bank/
    python -m studio sound check                       quality numbers of every bank sound (exit 1 if one fails)
    python -m studio sound verify                      the committed bank equals a fresh rebuild (exit 1 if not)
    python -m studio sound reel <out> [--no-video]     audition reel: <out>.wav / .txt index (/ .mp4)
    python -m studio sound reel <out> --before <dir>   before / after reel: every type's takes in <dir>, then the bank's
    python -m studio sound audit [--folder <dir>]      does each sound read as its name? (vs measured real sounds)
    python -m studio sound veto pop_3 [...]            "pop 3, no": out of every mix (kept by origin across rebuilds)
    python -m studio sound unveto pop_3 [...]
    python -m studio sound events [--write]            the event vocabulary (--write: studio/sound/events.json)
    python -m studio sound mix <cues.json> <seconds> <out.wav> [--pack <project> <pack>] [--report]
    python -m studio sound pack add --project <dir> --pack <name> --src <file> [--name <sound>] [--event <event>]
    python -m studio sound pack list --project <dir>
    python -m studio sound pack assign --project <dir> --pack <name> --sound <sound> --event <event or ''>
    python -m studio sound pack remove --project <dir> --pack <name> [--sound <sound>]
    python -m studio sound sfx moments|place|verify|library|uiset ...   frame-exact sound design (studio/sound/sfx_cli.py)
Add --json for JSON-lines output (a `result` event).
"""
import argparse, json, shutil, sys, tempfile
from pathlib import Path

from ..common import emit, json_cli, log, run_cli


def _report_bank(r):
    for x in r['rows']:
        extra = (f"t50 {x.get('t50_ms', '-')!s:>4} ms · echoes {x.get('echoes', '-')} · hits {x.get('hits', '-')}" if x['kind'] != 'typing' else 'continuous bed')
        log(f"{'FAIL' if x['problems'] else 'ok  '} {x['name']:14s} {x['ms']:6.0f} ms · {extra} · lows {x['lows_pct']:4.1f}% · >15k {x['highs_db']:5.1f} dB"
            f" · TP {x['true_peak_db']:6.2f} dBTP{'  VETOED' if x.get('vetoed') else ''}  {' · '.join(x['problems'])}")


def main():
    as_json = json_cli()
    a = sys.argv[1:]
    if not a or a[0] in ('-h', '--help', 'help'):
        print(__doc__); return 0
    cmd, rest = a[0], a[1:]
    if cmd == 'sfx':                                              # sound design of an edit, libraries, the interface set
        from .sfx_cli import main as sfx_main
        return sfx_main(rest)
    from . import bank as B
    if cmd == 'build':
        org = B.build(kinds=rest or None, log=log)
        emit('result', ok=True, files=len(org)); return 0
    if cmd == 'check':
        from . import quality as Q
        r = Q.check_bank(); _report_bank(r); rs = Q.resample_test()
        log(f"\nbank: {len(r['rows'])} files · {r['failed']} with problems · pitch shift images {rs:.0f} dB"
            + (f" · one source in two types: {r['shared_sources']}" if r['shared_sources'] else '') + (f" · missing types: {r['missing_types']}" if r['missing_types'] else ''))
        ok = not r['failed'] and rs < -60
        emit('result', ok=ok, files=len(r['rows']), failed=r['failed'], resample_db=round(rs, 1), rows=r['rows'] if as_json else None)
        return 0 if ok else 1
    if cmd == 'audit':
        from . import audit as A
        folder = rest[rest.index('--folder') + 1] if '--folder' in rest else None
        r = A.audit(folder)
        for k, s in r['per_kind'].items():
            log(f"  {k:14s} reads as its kind {s['first']}/{s['n']} first, {s['in3']}/{s['n']} in the first three, "
                f"{s['family']}/{s['n']} in its family · distance to real {s['distance']} · read as {', '.join(s['reads'])}")
        log(f"\naudit: {r['files']} files · first {r['first_pct']} % · first three {r['in3_pct']} % · family {r['family_pct']} % · "
            f"mean distance to real sounds of the same kind {r['distance']}")
        emit('result', ok=True, **{k: v for k, v in r.items() if k != 'rows' or as_json}); return 0
    if cmd == 'verify':
        tmp = Path(tempfile.mkdtemp(prefix='rs_bank_'))
        try:
            B.build(tmp, log=lambda *x: None); a_, b_ = B.digest(B.BANK), B.digest(tmp)
            diff = sorted(k for k in set(a_) | set(b_) if a_.get(k) != b_.get(k))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        log('bank matches a fresh rebuild' if not diff else f'{len(diff)} files differ: {diff[:10]}')
        emit('result', ok=not diff, differ=diff); return 0 if not diff else 1
    if cmd == 'reel':
        from . import reel
        out = rest[0] if rest else 'sound_reel'
        if '--before' in rest:                                    # the bank against an earlier one, type by type
            r = reel.compare(out, rest[rest.index('--before') + 1], video='--no-video' not in rest, log=log)
        else:
            r = reel.build(out, video='--no-video' not in rest, log=log)
        emit('result', ok=True, **r); return 0
    if cmd in ('veto', 'unveto'):
        done = B.veto(rest, undo=cmd == 'unveto', log=log); emit('result', ok=True, changed=done); return 0
    if cmd == 'events':
        from .presets import vocabulary
        v = vocabulary()
        if '--write' in rest:
            (Path(__file__).resolve().parent / 'events.json').write_text(json.dumps(v, indent=1) + '\n', encoding='utf-8')
        for k, e in v['events'].items(): log(f"  {k:18s} {e['sound'] or 'silence':22s} {e['use']}")
        emit('result', ok=True, **v); return 0
    if cmd == 'mix':
        from . import engine as E, packs as P, quality as Q
        from ..sfx import write_wav24
        cues = json.loads(Path(rest[0]).read_text(encoding='utf-8')); dur = float(rest[1]); out = rest[2]
        pack = P.load(rest[rest.index('--pack') + 1], rest[rest.index('--pack') + 2]) if '--pack' in rest else None
        st, rep = E.mix(cues, dur, pack=pack); write_wav24(out, st); q = Q.check_mix(st, rep['placed'])
        log(f"mix: {rep['events']} events -> {rep['sounds']} sounds · {rep['silent']} silent by design · {len(rep['thinning'])} thinning changes"
            f" · {q['lufs']} LUFS (3 s max {q['short_term_max']}) · true peak {q['true_peak_db']} dBTP · sync {q.get('sync_in_frame_pct', '-')}% in one frame -> {out}")
        if '--report' in rest:
            for r_, typ, t in rep['thinning']: log(f'  {t:7.3f} s  {typ:12s} {r_}')
        if rep['unknown']: log('  unknown events (silent):', rep['unknown'])
        emit('result', ok=not q['problems'], out=out, quality=q, sounds=rep['sounds'], thinning=len(rep['thinning'])); return 0
    if cmd == 'pack':
        from . import packs as P
        ap = argparse.ArgumentParser(prog='python -m studio sound pack')
        ap.add_argument('op', choices=['add', 'list', 'assign', 'remove']); ap.add_argument('--project', required=True)
        ap.add_argument('--pack'); ap.add_argument('--src'); ap.add_argument('--name'); ap.add_argument('--sound'); ap.add_argument('--event')
        o = ap.parse_args(rest)
        try:
            if o.op == 'add':
                if not o.pack or not o.src: raise P.PackError('add needs --pack and --src')
                r = P.add(o.project, o.pack, o.src, o.name, o.event)
            elif o.op == 'list': r = P.listing(o.project)
            elif o.op == 'assign':
                if not o.pack or not o.sound or o.event is None: raise P.PackError('assign needs --pack, --sound and --event')
                r = P.assign(o.project, o.pack, o.sound, o.event)
            else:
                if not o.pack: raise P.PackError('remove needs --pack')
                r = P.remove(o.project, o.pack, o.sound)
        except (P.PackError, OSError) as ex:
            emit('error', msg=str(ex)); log('error:', ex)
            if not as_json: print(str(ex), file=sys.stderr)
            return 2
        except Exception as ex:                                   # an undecodable file (ffmpeg) and the like
            msg = 'the file could not be read as audio' if 'ffmpeg' in repr(ex) or 'CalledProcessError' in type(ex).__name__ else str(ex)
            emit('error', msg=msg); log('error:', msg); return 2
        emit('result', ok=True, **r)
        if not as_json: print(json.dumps(r, indent=1))
        return 0
    print(__doc__); return 2


if __name__ == '__main__':
    sys.exit(run_cli(main) or 0)
