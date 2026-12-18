"""Private sound packs: a user's own sounds, for that user's projects only.

A pack lives in ONE project for now: `<project>.studio/sounds/<pack>/` (`pack.json` + one 48 kHz mono WAV per sound);
`pack_root()` is the only place that decides where packs live, so they can move to a per-user store later. A pack is
never copied into the shared bank, never listed for another project and never written to the idea vault. When the
plan names an active pack (`"sound_pack": "<name>"`), its sounds win over the bank for the events (or bank types)
they are assigned to; a sound with no event is a free sound, placed as the event `pack:<sound name>`.

Sounds are decoded with ffmpeg (any format it reads), trimmed of leading / trailing silence, given 1 ms / 8 ms fades
and levelled like the bank (-24 dBFS active RMS, peak <= -3 dBFS). They are not dried: the owner's sounds are his
design. At most 30 s each.
"""
import json, re, time
from pathlib import Path

import numpy as np

from . import bank as B, dsp
from .presets import PRESETS, PROFILE, canonical

SR = 48000
NAME = re.compile(r'^[a-z0-9][a-z0-9_-]{0,39}$')
MAX_SECONDS = 30.0
MAX_SOUNDS = 200


class PackError(ValueError):
    pass


def _name(v, what):
    v = str(v or '').strip().lower()
    if not NAME.match(v): raise PackError(f'{what} must be 1-40 characters: a-z, 0-9, "-" or "_" (starting with a letter or digit): {v!r}')
    return v


def pack_root(project):
    """Where a project's packs live (one function: the future per-user store changes only this)."""
    return Path(project) / 'sounds'


def project_of(video):
    """The project folder (`<stem>.studio`) of a render input: the cut lives inside it, a source video next to it."""
    p = Path(video).resolve()
    if p.parent.name.lower().endswith('.studio'): return p.parent
    if p.name.lower().endswith('.studio') and p.is_dir(): return p
    return p.parent / f'{p.stem}.studio'


def _event(ev):
    if ev in (None, ''): return ''
    e = canonical(ev)
    if e is None or e.startswith('pack:'): raise PackError(f'unknown event {ev!r} (see studio/sound/events.json)')
    return e


def _meta_path(folder): return Path(folder) / 'pack.json'


def _read(folder):
    try: return json.loads(_meta_path(folder).read_text(encoding='utf-8'))
    except (OSError, ValueError): return None


def _write(folder, meta):
    f = _meta_path(folder); tmp = f.with_suffix('.json.part')
    tmp.write_text(json.dumps(meta, indent=1, ensure_ascii=False) + '\n', encoding='utf-8'); tmp.replace(f)


def prepare(src):
    """Decode, trim silence, fade, level. Returns the mono signal."""
    y = B.read_audio(src)
    if not len(y): raise PackError('the file has no sound')
    if len(y) > MAX_SECONDS * SR + SR: raise PackError(f'a pack sound is at most {MAX_SECONDS:.0f} s')
    a = np.abs(y); thr = a.max() * 10 ** (-60 / 20); idx = np.where(a > thr)[0]
    if not len(idx) or a.max() < 1e-5: raise PackError('the file is silent')
    y = y[max(0, idx[0] - int(0.002 * SR)): idx[-1] + int(0.01 * SR)].copy()
    fi, fo = min(48, len(y) // 8), min(384, len(y) // 4)
    if fi: y[:fi] *= np.sin(np.linspace(0, np.pi / 2, fi)) ** 2
    if fo: y[-fo:] *= np.exp(np.linspace(0, -7, fo))
    return dsp.level(y, B.LEVEL_RMS)


def add(project, pack, src, name=None, event=None, limit=MAX_SOUNDS):
    """Add (or replace) a sound in a pack of this project. The source file is read, never moved or changed. `limit`:
    most sounds the pack may hold (a whole library imported at once: studio/sound/sfx_library.py)."""
    pack = _name(pack, 'pack'); name = _name(name or Path(src).stem.lower().replace(' ', '_')[:40], 'sound'); ev = _event(event)
    folder = pack_root(project) / pack; folder.mkdir(parents=True, exist_ok=True)
    meta = _read(folder) or {'name': pack, 'created': time.strftime('%Y-%m-%dT%H:%M:%S'), 'sounds': []}
    if len(meta['sounds']) >= limit and not any(s['name'] == name for s in meta['sounds']):
        raise PackError(f'a pack holds at most {limit} sounds')
    y = prepare(src)
    B.write_wav16(folder / f'{name}.wav', y, 7)
    entry = {'name': name, 'file': f'{name}.wav', 'event': ev, 'duration': round(len(y) / SR, 3),
             'peak_db': round(float(20 * np.log10(np.abs(y).max() + 1e-12)), 2), 'source': Path(src).name}
    meta['sounds'] = [s for s in meta['sounds'] if s['name'] != name] + [entry]
    _write(folder, meta)
    return {'pack': pack, 'sound': {k: entry[k] for k in ('name', 'file', 'event', 'duration', 'peak_db')}}


def listing(project):
    root = pack_root(project); out = []
    for d in sorted(p for p in root.glob('*') if p.is_dir()) if root.exists() else []:
        m = _read(d)
        if m: out.append({'name': d.name, 'sounds': [{k: s.get(k) for k in ('name', 'event', 'duration')} for s in m['sounds']]})
    return {'packs': out}


def assign(project, pack, sound, event):
    pack = _name(pack, 'pack'); sound = _name(sound, 'sound'); ev = _event(event)
    folder = pack_root(project) / pack; meta = _read(folder)
    if not meta: raise PackError(f'no pack {pack!r} in this project')
    hit = [s for s in meta['sounds'] if s['name'] == sound]
    if not hit: raise PackError(f'no sound {sound!r} in pack {pack!r}')
    hit[0]['event'] = ev; _write(folder, meta)
    return {'pack': pack, 'sound': {k: hit[0][k] for k in ('name', 'event', 'duration')}}


def remove(project, pack, sound=None):
    """Remove one sound, or the whole pack (its folder)."""
    pack = _name(pack, 'pack'); folder = pack_root(project) / pack; meta = _read(folder)
    if not meta: raise PackError(f'no pack {pack!r} in this project')
    if sound is None:
        gone = [s['name'] for s in meta['sounds']]
        for f in folder.glob('*'):
            if f.is_file(): f.unlink()
        folder.rmdir()
        return {'removed': gone, 'pack_removed': True}
    sound = _name(sound, 'sound')
    if not any(s['name'] == sound for s in meta['sounds']): raise PackError(f'no sound {sound!r} in pack {pack!r}')
    (folder / f'{sound}.wav').unlink(missing_ok=True)
    meta['sounds'] = [s for s in meta['sounds'] if s['name'] != sound]; _write(folder, meta)
    return {'removed': [sound], 'pack_removed': False}


class Pack:
    """An active pack as the engine sees it: which files cover which event or bank type."""

    def __init__(self, folder):
        self.folder = Path(folder); self.meta = _read(self.folder) or {'sounds': []}
        self.sounds = [s for s in self.meta['sounds'] if (self.folder / s['file']).exists()]

    def files(self, sel):
        return [self.folder / s['file'] for s in self.sounds if sel(s)]

    def for_event(self, ev):
        return self.files(lambda s: s.get('event') == ev)

    def by_name(self, name):
        return self.files(lambda s: s['name'] == name)

    def kind_of(self, name):
        """Mix profile of a free sound: its event's bank type, else a neutral one-shot ('pop')."""
        s = next((s for s in self.sounds if s['name'] == name), {})
        if not s.get('event'):                                            # the library index guessed what it is
            try: s = {**s, 'event': (json.loads((self.folder / 'index.json').read_text(encoding='utf-8')).get('sounds', {}).get(name) or {}).get('event')}
            except (OSError, ValueError): pass
        p = PRESETS.get(s.get('event') or '', None)
        if isinstance(p, tuple): return p[0]
        return s.get('event') if s.get('event') in PROFILE else 'pop'

    def signature(self):
        return [(s['name'], s.get('event'), (self.folder / s['file']).stat().st_mtime_ns) for s in self.sounds]


def load(project, name):
    """The active pack `name` of a project, or None (unknown / invalid names are ignored: the bank plays)."""
    try: name = _name(name, 'pack')
    except PackError: return None
    folder = pack_root(project) / name
    return Pack(folder) if _meta_path(folder).exists() else None
