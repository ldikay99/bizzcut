"""Listen to sound without ears: describe, match, find, compare, the listening timeline of an edit and its sound check.

    python -m studio listen describe <file> [--start s --end s]
    python -m studio listen match <file> --query "a soft wooden knock" [--alts "a click" "a pop"] [--start --end]
    python -m studio listen find <file> (--query "..." | --like <file> [--like-start --like-end]) [--top 5] [--start --end]
    python -m studio listen compare <a> <b> [--a-start --a-end --b-start --b-end] [--query "..."]
    python -m studio listen timeline (<file> | --edit) [--cut cut.mp4 --plan plan.json --words words.json]
                                     [--start --end] [--sheet out.png]
    python -m studio listen check (<file> | --edit) --cut cut.mp4 --plan plan.json [--words words.json] [--sheet out.png]
    python -m studio listen refs [--write]           the bank's reference profiles (studio/sound/hear_refs.json)

--edit listens to the edit itself: its mix and its exact parts (voice, music, effects) made by the export's chain.
A file with --cut / --plan is read against that edit (an export of it). Add --json for one JSON `result` line.
Model-free: measurements and rules (studio/sound/hear*.py); nothing heavy is loaded.
"""
import argparse, json, sys, time
from pathlib import Path

from .common import emit, json_cli, log, run_cli


def _ap():
    ap = argparse.ArgumentParser(prog='python -m studio listen')
    ap.add_argument('cmd', choices=['describe', 'match', 'find', 'compare', 'timeline', 'check', 'refs'])
    ap.add_argument('files', nargs='*')
    for k in ('start', 'end', 'a_start', 'a_end', 'b_start', 'b_end', 'like_start', 'like_end'):
        ap.add_argument('--' + k.replace('_', '-'), type=float)
    ap.add_argument('--query'); ap.add_argument('--alts', nargs='*'); ap.add_argument('--like'); ap.add_argument('--top', type=int, default=5)
    ap.add_argument('--edit', action='store_true'); ap.add_argument('--cut'); ap.add_argument('--plan'); ap.add_argument('--words')
    ap.add_argument('--sheet'); ap.add_argument('--write', action='store_true'); ap.add_argument('--label')
    return ap


def _compact_timeline(r, max_events=120):
    """What a caller needs from a timeline (the sheet holds the rest): the most prominent events in time order,
    loudness curves at 0.5 s, every cut and placed sound."""
    ev = sorted(r['events'], key=lambda e: -e['prominence_db'])[:max_events]
    lo = dict(r['loudness'])
    mo = lo.pop('momentary', None)
    if mo: lo['momentary_0_5s'] = {'t0': mo['t0'], 'dt': 0.5, 'lufs': mo['lufs'][::5]}
    keep = ('t', 'shape', 'band', 'prominence_db', 'bed_db', 'peak_dbfs', 'centroid_hz', 'length_ms', 'rise_ms')
    out = {k: v for k, v in r.items() if k not in ('events', 'loudness', 'text')}
    out['events'] = [{k: e[k] for k in keep if k in e} for e in sorted(ev, key=lambda e: e['t'])]
    out['events_total'] = len(r['events']); out['loudness'] = lo; out['transcript'] = r['text']
    if out.get('music', {}).get('beats') and len(out['music']['beats']) > 200: out['music']['beats'] = out['music']['beats'][:200]
    return out


def main():
    as_json = json_cli(); a = _ap().parse_args(sys.argv[1:]); t0 = time.perf_counter()
    from .sound import hear as H
    try:
        if a.cmd == 'refs':
            r = H.build_refs()
            if a.write: H.REFS.write_text(json.dumps(r, indent=0) + '\n', encoding='utf-8')
            log(f"bank reference profiles: {len(r['rows'])} sounds" + (f' -> {H.REFS.name}' if a.write else ''))
            emit('result', ok=True, sounds=len(r['rows'])); return 0
        if a.cmd in ('describe', 'match', 'find'):
            if not a.files: raise H.HearError(f'{a.cmd}: give a file')
            x = H.load(a.files[0], a.start, a.end); label = a.label or Path(a.files[0]).name
            if a.cmd == 'describe': r = H.describe(x, label)
            elif a.cmd == 'match':
                if not a.query: raise H.HearError('match: give query, a plain description of the sound ("a soft wooden knock")')
                r = H.match(x, a.query, a.alts, label)
            else:
                like = H.load(a.like, a.like_start, a.like_end) if a.like else None
                r = H.find(x, a.query, like, a.top, label)
                if a.start: r['found'] = [{**f, 'start': round(f['start'] + a.start, 3), 'end': round(f['end'] + a.start, 3)} for f in r['found']]
        elif a.cmd == 'compare':
            if len(a.files) < 2: raise H.HearError('compare: give two files (or the same file twice with --a-start/--a-end and --b-start/--b-end)')
            r = H.compare(H.load(a.files[0], a.a_start, a.a_end), H.load(a.files[1], a.b_start, a.b_end), a.query)
        else:
            from .sound import hear_edit as E, hear_timeline as T, hear_critique as C
            ctx = E.context(a.cut, a.plan, a.words) if a.cut and a.plan else None
            stems = None
            if a.edit:
                if not ctx: raise H.HearError('listening to the edit needs --cut and --plan')
                log('mixing the edit (the export\'s chain)'); stems = E.stems(a.cut, a.plan)
                x = stems['mix']; lossy = False; label = a.label or 'the edit'
            else:
                if not a.files: raise H.HearError(f'{a.cmd}: give a file, or --edit with --cut and --plan')
                x = H.load(a.files[0], a.start, a.end); lossy = bool(H.probe(a.files[0]).get('lossy')); label = a.label or Path(a.files[0]).name
            off = 0.0
            if a.edit and (a.start or a.end):
                import numpy as np
                s0, s1 = int((a.start or 0) * H.SR), int((a.end or len(x) / H.SR) * H.SR)
                x = x[s0:s1]; stems = {k: (v[s0:s1] if isinstance(v, np.ndarray) else v) for k, v in stems.items()}; off = a.start or 0.0
            elif a.start: off = a.start
            if ctx and off or (ctx and a.end):
                end = (a.end or 1e9)
                shift = lambda L, key='t': [{**d, key: round(float(d[key]) - off, 3)} for d in L if off - 0.5 <= float(d[key]) <= end + 0.5]
                ctx = {**ctx, 'cuts': shift(ctx['cuts']), 'sounds': shift(ctx['sounds']),
                       'words': [{**w, 's': float(w['s']) - off, 'e': float(w['e']) - off} for w in ctx['words'] if off <= float(w['s']) <= end]}
            if a.cmd == 'timeline':
                tl = T.timeline(x, cuts=(ctx or {}).get('cuts'), sounds=(ctx or {}).get('sounds'), words=(ctx or {}).get('words'),
                                fps=(ctx or {}).get('fps') or 30.0, t0=off, stems=stems)
                r = _compact_timeline(tl)
            else:
                r = C.critique(x, ctx, stems, lossy=lossy, label=label); r['text'] = C.text(r)
                tl = r.pop('_tl', None)
            if a.sheet:
                from .sound import hear_sheet as S
                tl = tl or T.timeline(x, cuts=(ctx or {}).get('cuts'), sounds=(ctx or {}).get('sounds'), words=(ctx or {}).get('words'),
                                      fps=(ctx or {}).get('fps') or 30.0, t0=off, stems=stems, detail=False)
                S.sheet(x, a.sheet, tl, ctx, stems, t0=off, title=f'{label}: {r.get("summary", "")[:150]}')
                r['sheet'] = True
            r['offset_s'] = off
        r['seconds'] = round(time.perf_counter() - t0, 2)
    except H.HearError as ex:
        emit('error', msg=str(ex)); log('error:', ex)
        if not as_json: print(str(ex), file=sys.stderr)
        return 2
    if not as_json: print(r.get('text') or r.get('transcript') or r.get('summary'))
    emit('result', ok=True, **r)
    return 0


if __name__ == '__main__':
    sys.exit(run_cli(main) or 0)
