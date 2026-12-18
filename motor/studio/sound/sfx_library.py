"""A user's own sound library, brought as a private pack: import many files at once, index every sound (what it is,
how long, how loud, where its hit is, what it sounds like in plain words) and search it by description.

The pack itself is a normal private pack (studio/sound/packs.py: `<project>/sounds/<pack>/`, pack.json + one levelled
48 kHz WAV per sound); this module adds `index.json` next to pack.json:
  {"version": 1, "sounds": {<name>: {role, event, duration, active_s, onset_ms, anchor_ms, attack_ms, decay_ms,
   source_lufs, source_peak_db, centroid_hz, low_pct, high_pct, noisy, words: [...], tokens: [...]}}}
`role` is what the sound is (whoosh, hit, click, pop, chime, riser, ...), guessed from its file name first (English
words) and from its measured shape otherwise; `event` is the product event it can play (studio/sound/presets EVENTS).
An event assigned by hand (sound_pack_assign) always wins over the guess. Nothing here is ever copied out of the pack.
"""
import json, re, time
from pathlib import Path

import numpy as np

from . import bank as B, dsp, packs as P

SR = 48000
LIBRARY_MAX = 600              # sounds in one library pack
INDEX_VERSION = 1

# role -> (product event, name patterns). The first role whose pattern matches the file name wins.
ROLES = [
    ('typing', 'typing', r'typing|keyboard|keystroke|typewriter'),
    ('key', 'key', r'\bkey(press)?\b|\bkeys?\b'),
    ('riser', 'riser', r'riser|\brise\b|rising|build ?up|swell|uplifter|tension'),
    ('sub_drop', 'sub_drop', r'sub ?drop|bass ?drop|sub ?boom|\b808\b|rumble'),
    ('hit', 'impact', r'\bhit\b|impact|punch|slam|boom|stinger|thud|braam|smash'),
    ('whip', 'whip', r'\bwhip\b|flick'),
    ('whoosh', 'whoosh', r'wh?oo?sh|swoosh|\bpass ?by\b|transition|\bfly\b|zoom'),
    ('swish', 'swish', r'swish|swipe|\bslide\b|sweep'),
    ('glitch', 'whip', r'glitch|stutter|static|digital ?noise'),
    ('click', 'click', r'click|\bmouse\b|button|\bpress\b'),
    ('tap', 'tap', r'\btap\b|touch'),
    ('toggle', 'toggle_on', r'toggle|switch'),
    ('tick', 'tick', r'\btick\b|\btock\b|clock|counter'),
    ('pop', 'pop', r'\bpop\b|bubble|blip|plop|appear'),
    ('message', 'message_in', r'message|\bchat\b|\bsms\b|incoming'),
    ('send', 'message_out', r'\bsend\b|\bsent\b|outgoing'),
    ('notify', 'notify', r'notif|alert|\bping\b'),
    ('chime', 'success', r'chime|\bbell\b|\bding\b|sparkle|shimmer|magic|harp|music ?box'),
    ('success', 'success', r'success|\bwin\b|complete|achievement|correct|reward|coin|cash|money'),
    ('error', 'error', r'error|\bfail|wrong|denied|buzzer'),
    ('camera', 'shutter', r'camera|shutter|photo|snapshot'),
    ('paper', 'paper', r'paper|page|\bbook\b|\bcard\b|\bflip\b|rustle'),
    ('stamp', 'stamp', r'stamp|\bseal\b'),
    ('drop', 'drop', r'\bdrop\b|\bland(ing)?\b|\bplace\b|\bsnap\b'),
    ('scan', 'scan', r'\bscan|\bbeep\b|\bdata\b|compute'),
    ('reveal', 'reveal', r'reveal|\bglow\b|light ?up'),
    ('ambience', '', r'ambien|\broom ?tone\b|atmos|\bwind\b|\brain\b|crowd|nature|drone|\bpad\b|\bbed\b'),
]
_ROLE_RX = [(r, e, re.compile(rx, re.I)) for r, e, rx in ROLES]
ROLE_EVENT = {r: e for r, e, _ in ROLES}


def _tokens(text):
    t = re.sub(r'([a-z])([A-Z])', r'\1 \2', str(text))
    return [w for w in re.split(r'[^a-z0-9]+', t.lower().replace('_', ' ')) if w and not w.isdigit()]


def _db(v): return float(20 * np.log10(max(float(v), 1e-12)))


def measure(y):
    """The shape of one levelled mono sound (48 kHz): where it starts, where its hit is, how it rises and falls, its
    colour (spectral centroid, lows, highs) and how noisy it is."""
    y = np.asarray(y, np.float32); n = len(y)
    a = np.abs(y); pk = float(a.max()) if n else 0.0
    if pk <= 0: return {'duration': round(n / SR, 3)}
    env = np.sqrt(np.convolve(y.astype(np.float64) ** 2, np.ones(240) / 240, 'same'))       # 5 ms RMS
    top = float(env.max())
    on = int(np.argmax(env >= top * 10 ** (-20 / 20)))
    anc = int(B.anchor(y))
    after = np.where(env[anc:] < top * 10 ** (-20 / 20))[0]
    dec = int(after[0]) if len(after) else n - anc
    act = np.where(env >= top * 10 ** (-40 / 20))[0]
    active = (act[-1] - act[0]) / SR if len(act) else 0.0
    seg = y[max(0, anc - 2048): anc + 6144] if n > 1024 else y
    w = np.hanning(len(seg)); S = np.abs(np.fft.rfft(seg * w)) ** 2; f = np.fft.rfftfreq(len(seg), 1 / SR)
    tot = float(S.sum()) + 1e-20
    cen = float((S * f).sum() / tot)
    low = float(S[f < 150].sum() / tot); high = float(S[f > 5000].sum() / tot)
    band = S[(f > 100) & (f < 12000)] + 1e-20
    flat = float(np.exp(np.mean(np.log(band))) / np.mean(band)) if len(band) else 0.0
    return {'duration': round(n / SR, 3), 'active_s': round(float(active), 3), 'onset_ms': round(on / SR * 1000, 1),
            'anchor_ms': round(anc / SR * 1000, 1), 'attack_ms': round(max(0, anc - on) / SR * 1000, 1), 'decay_ms': round(dec / SR * 1000, 1),
            'centroid_hz': round(cen), 'low_pct': round(low * 100, 1), 'high_pct': round(high * 100, 1), 'noisy': round(flat, 3)}


def words(m):
    """Plain words for how it sounds, from the numbers (searchable: punchy, dark, airy, tonal, short, long-tail...)."""
    if 'centroid_hz' not in m: return []
    w = []
    a = m['attack_ms']; c = m['centroid_hz']; d = m.get('active_s') or m['duration']
    w.append('punchy' if a <= 25 else 'soft-attack' if a <= 120 else 'swelling' if a <= 500 else 'slow-build')
    w.append('sub' if c < 200 else 'dark' if c < 700 else 'warm' if c < 1600 else 'mid' if c < 3200 else 'bright' if c < 6000 else 'airy')
    if m['low_pct'] >= 45: w.append('heavy')
    elif m['low_pct'] <= 2: w.append('thin')
    w.append('noisy' if m['noisy'] >= 0.35 else 'tonal' if m['noisy'] <= 0.08 else 'textured')
    w.append('tiny' if d < 0.12 else 'short' if d < 0.6 else 'medium' if d < 1.6 else 'long' if d < 5 else 'bed')
    if m['decay_ms'] >= 600 and d >= 0.6: w.append('long-tail')
    elif m['decay_ms'] <= 120 and d < 1.0: w.append('dry')
    return w


def guess_role(name, m):
    """(role, how): the first role whose words are in the file name, else one read from the measured shape."""
    text = ' '.join(_tokens(name))
    for r, _, rx in _ROLE_RX:
        if rx.search(text): return r, 'name'
    if 'centroid_hz' not in m: return 'pop', 'shape'
    d = m.get('active_s') or m['duration']; a = m['attack_ms']; c = m['centroid_hz']
    if d >= 4.0 and a >= 300: return 'ambience', 'shape'
    if a >= 450 and d >= 0.8: return 'riser', 'shape'
    if m['low_pct'] >= 45 and d >= 0.6: return ('sub_drop' if c < 250 else 'hit'), 'shape'
    if a <= 25 and m['low_pct'] >= 20 and d >= 0.35: return 'hit', 'shape'
    if m['noisy'] >= 0.3 and 0.12 <= d <= 2.0 and a >= 20: return ('whip' if d < 0.3 else 'whoosh'), 'shape'
    if d < 0.12 and c >= 1500: return 'click', 'shape'
    if m['noisy'] <= 0.12 and d >= 0.25: return 'chime', 'shape'
    return 'pop', 'shape'


def _index_path(folder): return Path(folder) / 'index.json'


def read_index(folder):
    try: return json.loads(_index_path(folder).read_text(encoding='utf-8'))
    except (OSError, ValueError): return {'version': INDEX_VERSION, 'sounds': {}}


def _write_index(folder, idx):
    f = _index_path(folder); tmp = f.with_suffix('.json.part')
    tmp.write_text(json.dumps(idx, indent=1, ensure_ascii=False) + '\n', encoding='utf-8'); tmp.replace(f)


def index_sound(folder, entry, src=None):
    """Index one sound of a pack (its levelled WAV; `src` = the original file, for its own loudness and peak)."""
    y = B.read_wav(Path(folder) / entry['file'])
    m = measure(y)
    role, how = guess_role(entry.get('source') or entry['name'], m)
    rec = {'role': role, 'role_from': how, 'event': ROLE_EVENT.get(role, ''), **m, 'words': words(m),
           'tokens': sorted(set(_tokens(entry['name']) + _tokens(Path(str(entry.get('source') or '')).stem)))}
    if src is not None:
        try:
            x = B.read_audio(src)
            if len(x): rec['source_peak_db'] = round(_db(np.abs(x).max()), 1); rec['source_lufs'] = round(float(dsp.loudness(np.stack([x, x], 1))), 1)
        except Exception:
            pass
    return rec


def reindex(project, pack):
    """(Re)build index.json of a pack from its sounds; keeps the measured source loudness of sounds already indexed."""
    pack = P._name(pack, 'pack'); folder = P.pack_root(project) / pack; meta = P._read(folder)
    if not meta: raise P.PackError(f'no pack {pack!r} in this project')
    old = read_index(folder).get('sounds', {}); out = {}
    for s in meta['sounds']:
        if not (folder / s['file']).exists(): continue
        rec = index_sound(folder, s)
        for k in ('source_peak_db', 'source_lufs'):
            if k in old.get(s['name'], {}): rec[k] = old[s['name']][k]
        out[s['name']] = rec
    idx = {'version': INDEX_VERSION, 'updated': time.strftime('%Y-%m-%dT%H:%M:%S'), 'sounds': out}
    _write_index(folder, idx)
    return summary(idx)


def _sound_name(src, taken):
    base = re.sub(r'[^a-z0-9_]+', '_', Path(src).stem.lower()).strip('_')[:36] or 'sound'
    if not base[0].isalnum(): base = 's' + base
    name, k = base, 2
    while name in taken: name = f'{base[:33]}_{k}'; k += 1
    return name


def import_files(project, pack, files, log=print):
    """Add many sound files to a library pack (made when missing) and index them. Names come from the file names
    (a-z 0-9 _ only, made unique). Returns {pack, added: [{name, role, event, duration, words}], failed: [{file, why}],
    summary}. A file that cannot be read, is silent or longer than 30 s is listed in `failed`, the rest go in."""
    pack = P._name(pack, 'pack'); folder = P.pack_root(project) / pack
    meta = P._read(folder) or {'sounds': []}
    taken = {s['name'] for s in meta['sounds']}; srcs = {s['name']: s.get('source') for s in meta['sounds']}
    added, failed = [], []
    idx = read_index(folder) if folder.exists() else {'version': INDEX_VERSION, 'sounds': {}}
    for f in files:
        name = next((n for n, src in srcs.items() if src == Path(f).name), None) or _sound_name(f, taken)
        try:
            r = P.add(project, pack, f, name=name, limit=LIBRARY_MAX)
        except P.PackError as ex:
            failed.append({'file': Path(f).name, 'why': str(ex)}); continue
        except Exception:
            failed.append({'file': Path(f).name, 'why': 'the file could not be read as audio'}); continue
        taken.add(name); srcs[name] = Path(f).name
        entry = next(s for s in P._read(folder)['sounds'] if s['name'] == name)
        rec = index_sound(folder, entry, src=f)
        idx.setdefault('sounds', {})[name] = rec
        added.append({'name': name, 'role': rec['role'], 'event': rec['event'], 'duration': rec['duration'], 'words': rec['words']})
        if len(added) % 25 == 0: log(f'  {len(added)} sounds indexed')
    idx['version'] = INDEX_VERSION; idx['updated'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    live = {s['name'] for s in (P._read(folder) or {'sounds': []})['sounds']}
    idx['sounds'] = {k: v for k, v in idx.get('sounds', {}).items() if k in live}
    if folder.exists(): _write_index(folder, idx)
    return {'pack': pack, 'added': added, 'failed': failed, 'summary': summary(idx)}


def summary(idx):
    roles = {}
    for r in idx.get('sounds', {}).values(): roles[r['role']] = roles.get(r['role'], 0) + 1
    return {'sounds': len(idx.get('sounds', {})), 'roles': dict(sorted(roles.items(), key=lambda kv: -kv[1]))}


def entries(project, pack):
    """[(name, index record, assigned event or '')] of a pack's live sounds."""
    pack = P._name(pack, 'pack'); folder = P.pack_root(project) / pack; meta = P._read(folder)
    if not meta: raise P.PackError(f'no pack {pack!r} in this project')
    idx = read_index(folder).get('sounds', {})
    out = []
    for s in meta['sounds']:
        if not (folder / s['file']).exists(): continue
        rec = idx.get(s['name']) or {'role': 'pop', 'event': '', 'duration': s.get('duration'), 'words': [], 'tokens': _tokens(s['name'])}
        out.append((s['name'], rec, s.get('event') or ''))
    return out


SYNONYMS = {'impact': 'hit', 'boom': 'hit', 'swoosh': 'whoosh', 'transition': 'whoosh', 'ding': 'chime', 'bell': 'chime',
            'notification': 'notify', 'keyboard': 'typing', 'mouse': 'click', 'button': 'click', 'bubble': 'pop', 'shutter': 'camera',
            'page': 'paper', 'build': 'riser', 'tension': 'riser', 'bass': 'sub_drop', 'low': 'heavy', 'soft': 'soft-attack',
            'sharp': 'punchy', 'crisp': 'punchy', 'subtle': 'thin', 'big': 'heavy', 'deep': 'dark', 'light': 'bright', 'quick': 'short'}


def search(project, pack, query='', role=None, event=None, min_dur=None, max_dur=None, target_dur=None, limit=12):
    """Sounds of a library pack ranked for a description: words of the query against the sound's name, its role, its
    event and its plain words (synonyms understood: 'impact' finds hits, 'subtle' finds thin sounds), filtered by
    role / event / length. Each result says why it matched."""
    q = _tokens(query); q = q + [SYNONYMS[w] for w in q if w in SYNONYMS]
    out = []
    for name, rec, assigned in entries(project, pack):
        ev = assigned or rec.get('event') or ''
        d = rec.get('active_s') or rec.get('duration') or 0
        if role and rec.get('role') != role: continue
        if event and ev != event: continue
        if min_dur is not None and d < float(min_dur): continue
        if max_dur is not None and d > float(max_dur): continue
        score, why = 0.0, []
        for w in q:
            if w in rec.get('tokens', []) or w in _tokens(name): score += 2.0; why.append(f'name has "{w}"')
            elif w == rec.get('role') or w == ev: score += 3.0; why.append(f'it is a {w}')
            elif w in rec.get('words', []): score += 1.5; why.append(f'sounds {w}')
        if q and score == 0: continue
        if target_dur:
            score -= min(2.0, abs(d - float(target_dur)) / max(0.1, float(target_dur)))
        out.append({'name': name, 'event': f'pack:{name}', 'plays_as': ev or rec.get('role'), 'role': rec.get('role'),
                    'assigned': bool(assigned), 'duration': rec.get('duration'), 'audible_s': rec.get('active_s'),
                    'hit_ms': rec.get('anchor_ms'), 'words': rec.get('words', []), 'score': round(score, 2), 'why': why[:4]})
    out.sort(key=lambda r: (-r['score'], r['name']))
    return {'pack': P._name(pack, 'pack'), 'query': query, 'results': out[:max(1, min(int(limit or 12), 50))], 'matched': len(out)}


def candidates(project, pack, event):
    """Library sounds that can play a product event, best first: those assigned to it by hand, then those whose
    guessed event is it (by how clearly the name says so). [] when the pack has none."""
    hand, guess = [], []
    for name, rec, assigned in entries(project, pack):
        if assigned == event: hand.append(name)
        elif not assigned and rec.get('event') == event: guess.append((0 if rec.get('role_from') == 'name' else 1, name))
    return hand + [n for _, n in sorted(guess)]
