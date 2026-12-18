"""The sound check of an edit or an export: a scorecard of the mix against the product's rules for talking videos,
with prioritised fixes that name the tool that makes each one. Model-free: every row is a measurement.

  critique(x, ctx=None, stems=None, lossy=False) -> {verdict, score, rows [{metric, value, range, status, weight, why,
                                                    fix [{text, tool?, args?, t?}]}], actions (critical first), summary}

Rows (weights: critical 3, major 2, minor 1; info rows are shown, not scored):
  loudness       integrated LUFS vs the plan's target (+-1 LU)                                  critical
  true_peak      <= the ceiling (-1 dBTP; a decoded AAC / MP3 may reach -0.5)                   critical
  clipping       no clipped samples                                                             critical
  start          the first sound within 0.5 s                                                   major
  dead_end       under 1 s of silence after the last sound                                     major
  gaps           no silent hole of 0.7 s or more inside                                         major
  music_level    music 6-20 LU under the voice while it talks (edit only: from the parts)       major
  over_words     no effect within 3 dB of the voice on a word (edit only: from the parts)        major
  sound_sync     placed sounds heard within one frame of their moment                          major
  join_clicks    no click where the cut joins two pieces (edit only: the voice part)           major
  consistency    loudness range (LRA) <= 8 LU for a talking video                               minor
  peak_moment    the loudest 3 s at most 5 LU over the integrated level                         minor
  placement      sounds on a cut follow the kit rules (taps lead, whoosh peaks after)           minor
  over_bed       effects ride 3-10 dB over the music bed where the music plays without the voice  minor
  ending         the music does not stop abruptly; the last word is not cut                     minor
  mono           L / R correlation >= 0.2 (phones play mono)                                    minor
  busy           at most 12 effects in any 10 s                                                 minor
  cuts_answered  share of transitions with a sound on them                                      info
"""
import numpy as np

from . import hear as H, hear_timeline as T, kit as K

WEIGHT = {'critical': 3, 'major': 2, 'minor': 1, 'info': 0}


def _row(metric, value, rng, ok, weight, why, fix=None, unit=''):
    status = 'n.a.' if value is None else ('ok' if ok else 'fix')
    return {'metric': metric, 'value': value, 'unit': unit, 'range': rng, 'status': status, 'weight': weight, 'why': why,
            'fix': (fix or []) if status == 'fix' else []}


def _f(text, tool=None, args=None, t=None):
    d = {'text': text}
    if tool: d['tool'] = tool
    if args is not None: d['args'] = args
    if t is not None: d['t'] = round(float(t), 2)
    return d


def critique(x, ctx=None, stems=None, lossy=False, label='the mix'):
    """Scorecard of a mix (see the module doc). ctx = hear_edit.context(...) (cuts, sounds, words, targets),
    stems = hear_edit.stems(...) parts of the same mix (edit only)."""
    x = H.as_stereo(x); ctx = ctx or {}; dur = len(x) / H.SR
    if dur < 1.0: return {'verdict': 'n.a.', 'score': None, 'rows': [], 'actions': [], 'summary': f'{label}: under 1 s: nothing to score (use listen_describe)'}
    tl = T.timeline(x, cuts=ctx.get('cuts'), sounds=ctx.get('sounds'), words=ctx.get('words'), fps=ctx.get('fps') or 30.0, stems=stems)
    lo = tl['loudness']; rows = []
    target = float(ctx.get('target_lufs', -10.0)); ceiling = float(ctx.get('ceiling', -1.0))
    # ---------- loudness and peaks
    v = lo.get('integrated_lufs')
    rows.append(_row('loudness', v, [target - 1, target + 1], v is not None and abs(v - target) <= 1.0, 'critical',
                     'how loud the video plays next to others: platforms do not turn a quiet video up',
                     [_f(f'{v} LUFS against the {target} LUFS target: the export masters to the target by itself; for this file, '
                         f"export again (or set the loudness: set_settings {{loudness: {target}}})", 'set_settings', {'loudness': target})] if v is not None else None, 'LUFS'))
    tp = lo.get('true_peak_dbtp'); lim = ceiling + (0.5 if lossy else 0.0)
    rows.append(_row('true_peak', tp, [None, lim], tp is not None and tp <= lim + 0.05, 'critical',
                     'over the ceiling the encode clips: crackle on the loudest hits',
                     [_f(f'true peak {tp} dBTP over {lim} dBTP: keep the ceiling at -1 dBTP (set_settings {{ceiling: -1}}) and export again; '
                         'if one effect sticks out, lower it (sfx_gain on its clip)', 'set_settings', {'ceiling': -1.0})], 'dBTP'))
    cl = lo.get('clipping', {}).get('samples', 0)
    rows.append(_row('clipping', cl, [0, 0], cl == 0, 'critical', 'clipped samples are audible distortion',
                     [_f(f"{cl} clipped samples at {', '.join(H.fmt_t(t) for t in lo['clipping']['times'][:5])}: export again with the ceiling at -1 dBTP")], 'samples'))
    # ---------- start, end, gaps
    sil = lo.get('silences', [])
    lead = next((g['dur'] for g in sil if g.get('where') in ('lead-in', 'whole file')), 0.0)
    rows.append(_row('start', round(lead, 2), [0, 0.5], lead <= 0.5, 'major', 'silence at the start loses viewers before the first word',
                     [_f(f'{lead:.1f} s of silence before the first sound: trim the start (delete_range {{start: 0, end: {max(0.0, lead - 0.1):.2f}}}) '
                         'or start the music at 0:00', 'delete_range', {'start': 0, 'end': round(max(0.0, lead - 0.1), 2)}, 0)], 's'))
    tail = next((g['dur'] for g in sil if g.get('where') == 'tail'), 0.0)
    rows.append(_row('dead_end', round(tail, 2), [0, 1.0], tail <= 1.0, 'major', 'dead air at the end makes the video feel unfinished',
                     [_f(f'{tail:.1f} s of silence at the end: trim it (delete_range {{start: {dur - tail + 0.15:.2f}, end: {dur:.2f}}}) or let the music ring out',
                         'delete_range', {'start': round(dur - tail + 0.15, 2), 'end': round(dur, 2)}, dur - tail)], 's'))
    holes = [g for g in sil if not g.get('where') and g['dur'] >= 0.7]
    rows.append(_row('gaps', len(holes), [0, 0], not holes, 'major', 'a silent hole mid-video reads as a mistake',
                     [_f(f"silent {g['dur']:.1f} s at {H.fmt_t(g['start'])}: close it (close_gaps / delete_range) or keep a bed (music, room tone) under it", 'delete_range',
                         {'start': round(g['start'] + 0.1, 2), 'end': round(g['end'] - 0.1, 2)}, g['start']) for g in holes[:5]]))
    # ---------- voice against music and effects (exact with the parts)
    vo = tl.get('voice') or {}
    mu = vo.get('music_under_voice_lu')
    if stems is not None:
        uv = float((ctx.get('music') or {}).get('under_voice', 9) or 9)
        fixm = []
        if mu is not None and mu < 6: fixm = [_f(f'the music is only {mu} LU under the voice: words get lost; push it down (set_music {{under_voice: {uv + 6 - mu:.0f}}}) or duck it more (duck 6-8)', 'set_music', {'under_voice': round(uv + 6 - mu)})]
        elif mu is not None and mu > 20: fixm = [_f(f'the music is {mu} LU under the voice: nobody hears it; bring it up (set_music {{under_voice: {max(6, uv - (mu - 14)):.0f}}}) or remove it', 'set_music', {'under_voice': round(max(6, uv - (mu - 14)))})]
        rows.append(_row('music_level', mu, [6, 20], mu is None or 6 <= mu <= 20, 'major', 'the voice must stay clear over the music while it talks', fixm, 'LU'))
    ow = tl.get('over_words') or []
    if stems is not None or ctx.get('sounds'):
        rows.append(_row('over_words', len(ow), [0, 0], not ow, 'major', 'an effect as loud as the voice on a word hides the word',
                         [_f(f"{w.get('sound')} at {H.fmt_t(w['t'])} on \"{w['word']}\"" + (f" ({w['over_voice_db']:+.1f} dB vs the voice)" if w.get('over_voice_db') is not None else '') +
                             ': move it into the pause before or after the word, or lower it 6 dB (sfx_gain -6 on its clip)', t=w['t']) for w in ow[:8]]))
    # ---------- sync of placed sounds
    snd = tl.get('sounds') or []
    if snd:
        # on the full mix (an export) a syllable can sit next to an effect: only offsets over two frames count there,
        # and an effect is never called inaudible (it may be under the voice's onset)
        lim = 0 if stems is not None else 2000 / (ctx.get('fps') or 30)
        bad = [s for s in snd if s['status'] in ('late', 'early') and abs(s['offset_ms'] or 0) > lim]
        quiet = [s for s in snd if s['status'] == 'not heard'] if stems is not None else []
        judged = [s for s in snd if s['status'] != 'shared'] or snd       # two sounds within 0.4 s are not judged
        share = round(1 - (len(bad) + len(quiet)) / len(judged), 2)
        fx_ = [_f(f"{s.get('sound')} meant for {H.fmt_t(s['t'])} is heard {s['offset_ms']:+.0f} ms off: move its clip (or the sound's `at`) by {-s['offset_ms'] / 1000:+.3f} s", t=s['t']) for s in bad[:6]]
        fx_ += [_f(f"{s.get('sound')} at {H.fmt_t(s['t'])} is not heard over the mix: raise it (sfx_gain +6) or remove it", t=s['t']) for s in quiet[:6]]
        rows.append(_row('sound_sync', share, [0.9, 1.0], share >= 0.9, 'major' if stems is not None else 'minor',
                         'a sound off the picture by more than a frame reads as a mistake', fx_, 'share on time'))
    # ---------- clicks at the joins of the cut
    if stems is not None and ctx.get('cuts'):
        ck = __import__('studio.sound.hear_edit', fromlist=['clicks_at_cuts']).clicks_at_cuts(stems['voice'], ctx['cuts'])
        xf = float(ctx.get('crossfade_ms', 20) or 20)
        rows.append(_row('join_clicks', len(ck), [0, 0], not ck, 'major', 'a click where two pieces join is heard on every jump cut',
                         [_f(f"click at the join {H.fmt_t(c['t'])} ({c['over_db']} dB over its surroundings): lengthen the crossfade (set_voice_audio {{crossfade_ms: {min(200, xf * 2):.0f}}}) or move that cut into a pause",
                             'set_voice_audio', {'crossfade_ms': round(min(200, xf * 2))}, c['t']) for c in ck[:6]]))
    # ---------- consistency and peaks
    lr = lo.get('lra_lu')
    rows.append(_row('consistency', lr, [None, 8.0], lr is None or lr <= 8.0, 'minor', 'a talking video should hold one level; big swings make viewers reach for the volume',
                     [_f(f'loudness range {lr} LU: even the voice out (set_voice_audio {{rider: 1, compress: 0.6}})', 'set_voice_audio', {'rider': 1, 'compress': 0.6})], 'LU'))
    mst = lo.get('max_short_term'); crest = round(mst['lufs'] - v, 1) if mst and v is not None else None
    rows.append(_row('peak_moment', crest, [None, 5.0], crest is None or crest <= 5.0, 'minor', 'one moment much louder than the rest plays too loud after normalising',
                     [_f(f"{H.fmt_t(mst['start'])}-{H.fmt_t(mst['end'])} is {crest} LU over the integrated level: lower the effect or music there", t=mst['start'])] if mst else None, 'LU'))
    # ---------- kit rules on cuts
    cuts = [c['t'] for c in ctx.get('cuts') or []]
    if snd and cuts:
        off_rule = []
        for s in snd:
            rule = K.offset_ms(s.get('sound'))
            if rule is None or s.get('offset_ms') is None: continue
            near = [c for c in cuts if abs(c - s['t']) <= 0.3]
            if not near: continue
            c = min(near, key=lambda c: abs(c - s['t'])); heard = (s['t'] + (s.get('expect') or 0.0) + s['offset_ms'] / 1000 - c) * 1000
            tol = max(K.TOL_MS, 1000 / (ctx.get('fps') or 30), T.SWELL_TOL_MS if s.get('swell') else 0)
            if abs(heard - rule) > tol:
                off_rule.append((s, c, heard, rule))
        rows.append(_row('placement', len(off_rule), [0, 0], not off_rule, 'minor', 'taps and clicks lead a cut, whoosh peaks land just after it',
                         [_f(f"{s.get('sound')} sits {heard:+.0f} ms from the cut at {H.fmt_t(c)}; the rule is {K.rule_text(s.get('sound'))} ({rule:+d} ms): move it {(rule - heard) / 1000:+.3f} s", t=c)
                          for s, c, heard, rule in off_rule[:6]]))
    # ---------- effects against the music bed
    if stems is not None and snd and np.abs(stems['music']).max() > 1e-4:
        lows = []; talk = [(float(w['s']), float(w['e'])) for w in ctx.get('words') or []]
        for s in snd:
            want = K.bed_db(s.get('sound'))
            if want is None: continue
            # the rule is for music on its own: while the voice talks the bed is ducked under it, and what an effect
            # must clear there is the voice (over_words), not the bed
            if any(a - 0.3 <= s['t'] <= b + 0.3 for a, b in talk): continue
            bed = K.bed_level(stems['music'], s['t'])
            if bed is None: continue
            mixlvl = K._l50(stems['music'] + stems['fx'], int((s['t'] - 0.02) * H.SR), int((s['t'] + 0.15) * H.SR))
            if mixlvl is None: continue
            over = mixlvl - bed
            if over < want - 4 or over > want + 8: lows.append((s, round(over, 1), want))
        rows.append(_row('over_bed', len(lows), [0, 0], not lows, 'minor', 'over music an effect reads when it rides 3-10 dB over the bed: lower is buried, higher sticks out',
                         [_f(f"{s.get('sound')} at {H.fmt_t(s['t'])} is {o:+.1f} dB over the music bed (aim {w:+.1f}): {'raise' if o < w else 'lower'} it {abs(w - o):.0f} dB (sfx_gain on its clip)", t=s['t']) for s, o, w in lows[:6]]))
    # ---------- ending
    end_fix = []
    if stems is not None and np.abs(stems['music']).max() > 1e-4:
        mm = H.mono(stems['music']); last = mm[-int(0.05 * H.SR):]; body = mm[-int(1.5 * H.SR):-int(0.5 * H.SR)]
        if len(body) and np.sqrt(np.mean(last ** 2)) > 0.5 * np.sqrt(np.mean(body ** 2)) + 1e-6:
            end_fix.append(_f('the music is still at full level in the last 50 ms: it stops abruptly (set_music {ending: "fade"})', 'set_music', {'ending': 'fade'}, dur - 0.05))
    ws = ctx.get('words') or []
    if ws and float(ws[-1]['e']) > dur - 0.03:
        end_fix.append(_f(f"the last word \"{ws[-1].get('w', '')}\" ends at the very last frame: it may be cut; leave 0.2-0.4 s after it", t=float(ws[-1]['e'])))
    rows.append(_row('ending', len(end_fix), [0, 0], not end_fix, 'minor', 'the end should land: no abrupt music stop, no cut word', end_fix))
    # ---------- mono, density
    mm = H.measure(x, light=True); corr = mm.get('correlation')
    rows.append(_row('mono', corr, [0.2, 1.0], corr is None or corr >= 0.2, 'minor', 'phones often play mono: out-of-phase sound cancels',
                     [_f(f'L / R correlation {corr}: something is out of phase or too wide (a stereo-widened bed?); narrow it')], 'corr'))
    if snd:
        ts = np.array(sorted(s['t'] for s in snd)); dens = max(int(np.sum((ts >= t) & (ts < t + 10))) for t in ts)
        rows.append(_row('busy', dens, [0, 12], dens <= 12, 'minor', 'too many effects turn into noise; keep them for the moments that matter',
                         [_f(f'{dens} effects in 10 s: keep the ones on the key moments, turn the rest off (sfx: "off" on their clips)')], 'per 10 s'))
    sy = tl.get('sync')
    if sy and sy['stats'].get('n'):
        trc = [i for i in sy['items'] if i.get('transition')]
        if trc:
            share = round(float(np.mean([i['status'] in ('OK', 'near', 'swell') for i in trc])), 2)
            rows.append({'metric': 'cuts_answered', 'value': share, 'unit': 'share', 'range': None, 'status': 'info', 'weight': 'info',
                         'why': 'transitions that carry a sound on the cut', 'fix': []})
    # ---------- verdict
    scored = [r for r in rows if r['weight'] != 'info' and r['status'] in ('ok', 'fix')]
    tot = sum(WEIGHT[r['weight']] for r in scored) or 1; good = sum(WEIGHT[r['weight']] for r in scored if r['status'] == 'ok')
    score = round(good / tot, 2); crit = sum(r['status'] == 'fix' and r['weight'] == 'critical' for r in rows)
    major = sum(r['status'] == 'fix' and r['weight'] == 'major' for r in rows)
    verdict = 'ready' if not crit and not major else 'close' if not crit and major <= 2 else 'needs work'
    actions = []
    for r in sorted((r for r in rows if r['status'] == 'fix'), key=lambda r: -WEIGHT[r['weight']]):
        for f in r['fix']: actions.append({'weight': r['weight'], 'metric': r['metric'], **f})
    first = actions[0]['text'] if actions else None
    summ = (f"{label}: {verdict} ({int(score * 100)} % of the weighted checks pass; {crit} critical, {major} major). "
            f"{v} LUFS, true peak {tp} dBTP" + (f', music {mu} LU under the voice' if mu is not None else '') +
            (f'. Fix first: {first}' if first else '. Nothing to fix.'))
    return {'verdict': verdict, 'score': score, 'critical': crit, 'major': major, 'rows': rows, 'actions': actions,
            'summary': summ, 'timeline_summary': tl['summary'], 'loudness': {k: lo.get(k) for k in ('integrated_lufs', 'true_peak_dbtp', 'lra_lu', 'max_short_term')},
            'source': 'parts' if stems is not None else 'mix', '_tl': tl}


def export_check(out, cut, plan_path, loudness=None, log=lambda *a: None):
    """The sound check of a freshly exported file against its edit (the engine's export appends it to its result):
    {verdict, score, summary, actions (the first 5)}, or {error} - it never fails the export. Off with
    REEL_EXPORT_SOUND_CHECK=0; skipped for files over 15 minutes (check_sound reads them on request)."""
    import os, time
    from pathlib import Path
    if os.environ.get('REEL_EXPORT_SOUND_CHECK', '1') == '0' or not os.path.exists(out): return None
    t0 = time.perf_counter()
    try:
        from . import hear_edit as E
        pr = H.probe(out)
        if not pr.get('has_audio'): return None
        if (pr.get('duration') or 0) > 900: return {'skipped': 'longer than 15 minutes: run check_sound on this export'}
        words = Path(cut).with_name('words_out.json')
        ctx = E.context(cut, plan_path, str(words) if words.exists() else None)
        if loudness is not None:
            from ..master import PRESETS
            ctx['target_lufs'] = PRESETS.get(loudness, ctx['target_lufs']) if isinstance(loudness, str) else float(loudness)
        r = critique(H.load(out), ctx, None, lossy=bool(pr.get('lossy')), label=Path(out).name)
        log(f"sound check: {r['summary']}")
        return {'verdict': r['verdict'], 'score': r['score'], 'summary': r['summary'], 'actions': [{k: v for k, v in a.items()} for a in r['actions'][:5]],
                'seconds': round(time.perf_counter() - t0, 1), 'more': 'check_sound {id, source: {export: "<this file name>"}} for every row and the sheet'}
    except Exception as ex:                                          # a check that cannot run says so; the file is fine
        return {'error': f'the sound check could not run: {str(ex)[:160]}'}


def text(r):
    L = [r['summary'], '']
    for row in r['rows']:
        if row['status'] == 'n.a.': continue
        rng = row['range']
        rs = '' if not rng else f" (range {'' if rng[0] is None else rng[0]}..{'' if rng[1] is None else rng[1]})"
        L.append(f"[{row['status']:4s}] {row['metric']:13s} {row['value']} {row['unit']}{rs} - {row['weight']}")
        for f in row['fix']: L.append(f"        -> {f['text']}")
    return '\n'.join(L)
