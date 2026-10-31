"""Check the sound design of an edit without listening: the sfx bus is mixed exactly as the export mixes it and
measured.

  sync       for every sound the sound design placed (plan.audio.sounds with `by: "sfx"`): where its hit really is
             in the mixed track (the first point within 1.5 dB of its loudest, read on the audio) against the moment's
             frame; reported in ms and frames. Pass: every isolated sound within one frame. Sounds the engine thinned
             (spacing, density) are listed, not judged.
  peaks      true peak of the whole effects bus (synthesised effect sounds + bank events), pass at -1.0 dBTP or lower.
  loudness   integrated loudness of the bus and its loudest 3 s, and (with the cut's file) how far under the voice it
             sits: 6-20 LU under the voice keeps the words in front.
  pace       sounds per 10 s, the longest silent stretch, the first sound (the hook).
"""
import math, tempfile
from pathlib import Path

import numpy as np

from . import dsp

SR = 48000
LU_UNDER_VOICE = (6.0, 20.0)
CEILING = -1.0


def _cues_of(plan_doc, pack=None):
    """(all effect events as the export builds them, bank cues for the engine, bank flag)."""
    from .. import sfx as SFX
    from .sfx_moments import load
    meta = plan_doc if isinstance(plan_doc, dict) else {}
    on = lambda v: str(v).lower() in ('1', 'true', 'yes')
    tracks = meta.get('tracks') if isinstance(meta.get('tracks'), dict) else {}
    lane = (tracks.get('sfx') or {}) if isinstance(tracks.get('sfx'), dict) else {}
    if on(lane.get('mute')): return [], [], False
    ev = SFX.events(load(plan_doc)) if str(meta.get('sfx', True)).lower() not in ('false', '0', 'no') else []
    audio = meta.get('audio') if isinstance(meta.get('audio'), dict) else {}
    ev += SFX.placed(audio.get('sounds'))
    bank = on(meta.get('sfx_bank'))
    _synth, cues = SFX.bank_events(sorted(ev, key=lambda x: x[0]), bank)
    return sorted(ev, key=lambda x: x[0]), cues, bank


def measure_anchor(mono, t, win=0.04):
    """Where the hit of what sounds around t really is (s), or None outside the track."""
    from .bank import anchor
    a, b = int((t - win) * SR), int((t + win) * SR)
    if a < 0 or b > len(mono): return None
    return (a + anchor(mono[a:b])) / SR


def verify(plan_doc, duration, fps=30.0, pack=None, voice_file=None, words=None):
    from .. import sfx as SFX
    from . import engine as E
    fps = float(fps or 30.0)
    ev, cues, bank = _cues_of(plan_doc, pack)
    report = {'fps': fps, 'duration': round(float(duration), 3), 'problems': [], 'fixes': []}
    # 1. the bank events alone (what we can place to the sample), then the whole bus as the export renders it
    st, rep = E.mix(cues, duration, pack=pack) if cues else (np.zeros((int(duration * SR), 2), np.float32), {'placed': [], 'thinning': []})
    mono = st.mean(1)
    ours = [c for c in ((plan_doc.get('audio') or {}).get('sounds') or []) if isinstance(c, dict) and c.get('by') == 'sfx']
    placed = rep.get('placed', [])
    rows, dropped = [], []
    for c in ours:
        t = float(c['t']); hit = [p for p in placed if abs(p['t'] - t) < 1e-3]
        if not hit: dropped.append({'t': t, 'event': c.get('event'), 'why': 'thinned by the engine (spacing / density) or no such sound'}); continue
        frame_t = int(c.get('frame', round((t - c.get('lead_ms', 0) / 1000) * fps))) / fps
        lone = sum(1 for p in placed if abs(p['t'] - t) < 0.08) == 1 and not any(p['type'] == 'typing' and p['t'] - 0.08 < t < p['t'] + p.get('dur', 0.5) + 0.12 for p in placed)
        if not lone: continue
        a = measure_anchor(mono, t)
        if a is None: continue
        # judged against where the design put the hit (the moment's frame + the event's lead: taps a hair early,
        # moves peaking after the motion starts); the distance to the moment's frame itself is reported too
        rows.append({'t': round(t, 4), 'event': c.get('event'), 'hit_s': round(a, 4), 'engine_ms': round(abs(a - t) * 1000, 2),
                     'lead_ms': c.get('lead_ms', 0), 'from_moment_ms': round((a - frame_t) * 1000, 2), 'frames': round(abs(a - t) * fps, 3)})
    if rows:
        fr = np.array([r['frames'] for r in rows])
        report['sync'] = {'judged': len(rows), 'within_one_frame_pct': round(float(np.mean(fr <= 1.0) * 100), 1),
                          'max_frames': round(float(fr.max()), 3), 'median_frames': round(float(np.median(fr)), 3),
                          'max_engine_ms': round(max(r['engine_ms'] for r in rows), 2),
                          'max_from_moment_ms': round(max(abs(r['from_moment_ms']) for r in rows), 1), 'worst': sorted(rows, key=lambda r: -r['frames'])[:3]}
        if fr.max() > 1.0:
            report['problems'].append(f"sync: {int(np.sum(fr > 1.0))} sound(s) more than one frame from their moment")
            report['fixes'].append('run sfx_place again (it snaps to the frame grid); a sound moved by hand: put its t on the frame')
    else:
        report['sync'] = {'judged': 0, 'note': 'no isolated sound of the sound design to judge (none placed, or all overlap others)'}
    report['dropped'] = dropped
    if dropped:
        report['fixes'].append(f'{len(dropped)} placed sound(s) were thinned by the engine: they sat too close to a more important one')
    # the whole effects bus, as the export renders it (synthesised effect sounds + bank events + pack)
    with tempfile.TemporaryDirectory(prefix='rs_sfxv_') as tmp:
        out = Path(tmp) / 'sfx.wav'
        if ev: SFX.render_track(ev, duration, out, bank=bank, pack=pack)
        bus = _read24(out) if ev else np.zeros((int(duration * SR), 2), np.float32)
    tp = dsp.true_peak_db(bus) if len(bus) and np.abs(bus).max() > 0 else -120.0
    lufs = dsp.loudness(bus) if np.abs(bus).max() > 0 else -70.0
    short = dsp.short_term_max(bus) if np.abs(bus).max() > 0 else -70.0
    report['peaks'] = {'true_peak_dbtp': round(float(tp), 2), 'ceiling': CEILING}
    if tp > CEILING + 0.05:
        report['problems'].append(f'true peak {tp:.1f} dBTP on the effects bus (ceiling {CEILING})')
        report['fixes'].append('lower the loudest sounds (gain_db) or the sfx row volume (set_audio_beds sfx gain_db)')
    report['loudness'] = {'sfx_lufs': round(float(lufs), 1), 'sfx_short_term_max': round(float(short), 1)}
    if voice_file and Path(voice_file).exists():
        from ..master import integrated
        v, _ = integrated(voice_file)
        if v > -60:
            gap = v - lufs
            report['loudness'].update({'voice_lufs': round(v, 1), 'sfx_under_voice_lu': round(float(gap), 1), 'target_lu': list(LU_UNDER_VOICE)})
            if gap < LU_UNDER_VOICE[0]:
                report['problems'].append(f'the effects sit only {gap:.1f} LU under the voice')
                report['fixes'].append('density "minimal", or a negative sfx row gain (set_audio_beds {sfx: {gain_db: -4}})')
            elif gap > LU_UNDER_VOICE[1] and lufs > -69:
                report['problems'].append(f'the effects sit {gap:.1f} LU under the voice: barely heard')
                report['fixes'].append('raise the sfx row gain (set_audio_beds {sfx: {gain_db: 3}})')
    # pace, counting what the listener hears: every sound of the bus
    times = sorted({round(t, 3) for t, *_ in ev})
    dur = float(duration)
    per10 = max((sum(1 for u in times if a <= u < a + 10) for a in [max(0.0, x - 5) for x in times] or [0.0]), default=0)
    gaps = [b - a for a, b in zip([0.0] + times, times + [dur])]
    report['pace'] = {'sounds': len(times), 'max_in_10s': per10, 'longest_gap_s': round(max(gaps), 2) if gaps else None,
                      'first_sound_s': round(times[0], 3) if times else None}
    if times and times[0] > 2.0: report['fixes'].append('nothing sounds in the first 2 s: a sound on the hook helps (sfx_place does it when a moment is there)')
    if per10 > 12: report['problems'].append(f'{per10} sounds in 10 s: a machine gun'); report['fixes'].append('density "minimal" or "balanced"')
    if words:
        from .sfx_moments import speech_spans, in_speech
        sp = speech_spans(words)
        report['pace']['ours_under_speech'] = sum(1 for c in ours if in_speech(float(c['t']), sp))
    report['ok'] = not report['problems']
    return report


def _read24(path):
    import wave
    with wave.open(str(path), 'rb') as w:
        n, ch, sw = w.getnframes(), w.getnchannels(), w.getsampwidth(); raw = w.readframes(n)
    if sw == 3:
        b = np.frombuffer(raw, np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16); x = np.where(v >= 1 << 23, v - (1 << 24), v).astype(np.float32) / (1 << 23)
    else:
        x = np.frombuffer(raw, '<i2').astype(np.float32) / 32768
    return x.reshape(-1, ch)
