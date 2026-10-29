"""Write web/test/fixtures/sound_events.json: plans and the sound-effect events the ENGINE plays for them
(studio.render.load_plan + sound_parts), so web/src/preview/audio/events.ts can be checked against the engine.

    .venv/Scripts/python tools/sound_events_fixture.py [plan.json ...]

Extra plans (real projects) are reduced to the keys that matter for sound (no file paths) before they are stored.
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from studio.render import load_plan, plan_meta, sound_parts  # noqa: E402

KEEP = {'id', 'fx', 'start', 'end', 'at', 'track', 'enabled', 'sfx', 'sfx_gain', 'dir', 'labels', 'images', 'text', 'ticks', 'times', 'stagger', 'speed', 'in', 'scene_sounds'}


def t(fx, start, end=None, **kw):
    return {'fx': fx, 'start': start, 'end': end if end is not None else start + 1.0, **kw}


EVERY = [t('whip', 1, 1.3, at=1.15, dir='left', track='transitions'), t('whip', 2, 2.3, dir='right', track='transitions'),
         t('zoom-in', 3, 3.4, at=3.2, track='transitions'), t('zoom-through', 4, 4.4, track='transitions'),
         t('spin-zoom', 5, 5.4, at=5.1, track='transitions'), t('zoom-out', 6, 6.4, track='transitions'),
         t('crash-zoom', 7, 7.4, at='7.2', track='transitions'), t('zoom-blur', 8, 8.4, track='transitions'),
         t('flash', 9, 9.4, at=9.2, track='transitions'), t('refs', 10, 12, labels='a|b|c', stagger='0.2', track='overlay'),
         t('refs', 12.5, 13, images='@1|@2', track='overlay'), t('refs', 13.2, 13.8, track='overlay'),
         t('orbit', 14, 16, track='overlay'), t('messages', 16, 18, text='hi|there|you', track='overlay'),
         t('split-headline', 18, 19, track='text'), t('spotlight', 19, 20, track='text'),
         t('todo', 20, 22, ticks='20.5||21.2', track='overlay'), t('tap', 22, 23, track='overlay'), t('tap', 23, 24, at=23.6, track='overlay'),
         t('headline-box', 24, 25, track='text'), t('lean-in', 25, 26, track='camera'), t('lean-in', 26, 27, speed=2, track='camera'),
         t('reject-stamp', 27, 28, track='overlay'), t('kinetic', 28, 29, times='28.2|28.6', track='text'), t('kinetic', 29, 30, track='text'),
         t('phone-fan', 30, 31, track='overlay'), t('noise', 31, 32, track='overlay'), t('carousel-spin', 32, 33, track='overlay'),
         t('lineup', 33, 34, track='overlay'), t('place-in-grid', 34, 35, track='overlay'), t('warp-zoom', 35, 35.4, track='transitions'),
         t('shake-cut', 36, 36.4, track='transitions'), t('speed-ramp', 37, 38, track='camera'), t('film-burn', 38, 38.6, track='transitions'),
         t('rgb-split', 39, 39.3, track='transitions'), t('blur-dissolve', 40, 40.6, track='transitions'), t('punch-in', 41, 42, track='camera'),
         t('text', 42, 43, text='no sound', track='text')]

PLANS = {
    'every-mapping': {'effects': EVERY},
    'overrides': {'effects': [t('whip', 1, 1.3, at=1.15, track='transitions', sfx='shutter'), t('flash', 3, 3.4, at=3.2, track='transitions', sfx_gain=-4),
                              t('flash', 5, 5.4, track='transitions', sfx='off'), t('zoom-in', 6, 6.4, track='transitions', sfx=False),
                              t('refs', 7, 8, labels='a|b', track='overlay', sfx_gain='-2.5'), t('tap', 9, 10, track='overlay', sfx='swoosh-up', at=9.5),
                              t('punch-in', 11, 12, track='camera', sfx='notify'), t('spotlight', 12, 13, track='text', enabled=False),
                              t('headline', 14, 15, track='text'), t('stamp', 15, 16, track='overlay'), t('fan', 16, 17, track='overlay')]},
    'rows': {'tracks': {'overlay': {'mute': True}, 'text-2': {'kind': 'text', 'order': 1}, 'camera': {'hidden': True}},
             'effects': [t('refs', 1, 2, labels='a', track='overlay'), t('kinetic', 2, 3, times='2.1', track='text-2'), t('kinetic', 2, 3, times='2.1', track='text'),
                         t('punch-in', 4, 5, track='camera'), t('zoom-in', 6, 6.4, track='transitions'), t('speed-ramp', 7, 8, track='camera-2')]},
    'solo': {'tracks': {'text': {'solo': True}}, 'effects': [t('kinetic', 1, 2, track='text'), t('flash', 3, 3.4, track='transitions')]},
    'sfx-bed-muted': {'tracks': {'sfx': {'mute': True}}, 'effects': [t('flash', 3, 3.4, track='transitions')], 'audio': {'sounds': [{'t': 1, 'sound': 'pop'}]}},
    'sfx-off': {'sfx': False, 'effects': [t('flash', 3, 3.4, track='transitions')], 'audio': {'sounds': [{'t': 1, 'sound': 'pop'}]}},
    'placed': {'effects': [], 'audio': {'sounds': [{'t': 2, 'sound': 'swoosh-up', 'dur': '0.5'}, {'t': 1, 'sound': 'unknown'}, {'t': 3, 'sound': 'typing', 'align': 'start', 'dur': 1.5, 'gain_db': -10},
                                                   {'at': 4, 'sound': 'whoosh', 'pan': [0.2, -0.2], 'seed': '2'}, {'t': 'x', 'sound': 'pop'}]}},
    'riser': {'music': {'file': 'song.mp3', 'riser': True}, 'effects': [t('flash', 3, 3.4, at=3.2, track='transitions'), t('spotlight', 3.6, 5, track='text'), t('spotlight', 8, 9, track='text')]},
    'riser-hits': {'music': {'file': 'song.mp3', 'riser': 'yes', 'hits': [2.5]}, 'effects': [t('flash', 3, 3.4, at=3.2, track='transitions')]},
    'riser-music-muted': {'music': {'file': 'song.mp3', 'riser': True}, 'tracks': {'music': {'mute': True}}, 'effects': [t('flash', 3, 3.4, at=3.2, track='transitions')]},
    'scene-sounds': {'effects': [
        t('media', 2, 6, src='take.mp4', track='video-2', scene_sounds=[{'t': 0.4, 'event': 'message_in'}, {'t': 1.2, 'event': 'typing', 'dur': 0.8, 'gain_db': -2},
                                                                         {'t': 2.5, 'event': 'counter_tick', 'serie': True, 'pan': 0.3}, {'t': 9, 'event': 'success'}, {'t': 1, 'nope': 1}]),
        t('media', 8, 10, src='take2.mp4', track='video-2', **{'in': 1.0}, speed=2, sfx_gain=-3,
          scene_sounds='[{"t": 0.5, "event": "pop"}, {"t": 2.0, "event": "tick"}, {"t": 4.5, "event": "whoosh"}, {"t": 6, "event": "success"}]'),
        t('media', 11, 12, src='take3.mp4', track='video-2', sfx='off', scene_sounds=[{'t': 0.2, 'event': 'pop'}]),
        t('media', 13, 14, src='take4.mp4', track='video-2', scene_sounds='not json')],
        'audio': {'sounds': [{'t': 1.5, 'event': 'notify', 'gain_db': -3}, {'at': 3, 'event': 'call_ring', 'pan': '-0.4'}, {'t': 4, 'event': 'pop', 'sound': 'pop'}]}},
    'ties': {'effects': [t('kinetic', 2, 3, times='2.5', track='text'), t('punch-in', 2.5, 3, track='camera'), t('speed-ramp', 1, 3, at=2.5, track='camera'),
                         t('flash', 2.3, 2.7, at=3.3, track='transitions')]},
}


def reduce(plan):
    out = {k: plan[k] for k in ('sfx', 'tracks', 'audio') if k in plan}
    m = plan.get('music')
    if m: out['music'] = {**({'file': m} if isinstance(m, str) else {k: v for k, v in m.items() if k != 'file'}), 'file': 'song.mp3'}
    if isinstance(out.get('audio'), dict): out['audio'] = {k: v for k, v in out['audio'].items() if k == 'sounds'}
    out['effects'] = [{k: v for k, v in e.items() if k in KEEP} for e in plan.get('effects', []) if e.get('fx') != 'media']
    return out


def main():
    plans = dict(PLANS)
    for p in sys.argv[1:]:
        doc = json.loads(Path(p).read_text(encoding='utf-8'))
        plans[f'project-{len(plans)}'] = reduce(doc)
    out = []
    for name, plan in plans.items():
        plan = {'version': 2, **plan}
        ev, _, _ = sound_parts(load_plan(json.loads(json.dumps(plan))), plan_meta(plan))
        out.append({'name': name, 'plan': plan, 'events': [[round(float(a), 6), b, {k: (list(v) if isinstance(v, tuple) else v) for k, v in c.items()}, round(float(d), 6)] for a, b, c, d in ev]})
    f = ROOT / 'web' / 'test' / 'fixtures' / 'sound_events.json'; f.parent.mkdir(exist_ok=True)
    f.write_text(json.dumps(out, indent=1), encoding='utf-8')
    print('wrote', f, len(out), 'plans,', sum(len(x['events']) for x in out), 'events')


if __name__ == '__main__':
    main()
