"""Audition reel: every bank sound on its own, numbered, so a person can choose BY EAR and say "pop 3, no"
(-> `python -m studio sound veto pop_3`). Adapted from the owner's kit (muestrario).

Each sound sits alone in its slot (its peak at 0.35 s into a 1 s slot; longer slots for long sounds) at the level it
has in a video (its type's profile + the fixed master gain). Then every event of the vocabulary once with what it plays
(a deliberate silence shows as such), and a short scene-like sequence through the whole engine (presets + thinning).
Writes <out>.wav, <out>.txt (index: second -> number -> sound -> events -> origin) and, with video, <out>.mp4 with the
number and name on screen.
"""
import json, os, shutil, subprocess, tempfile
from pathlib import Path

import numpy as np

from . import bank as B, engine as E
from .presets import EVENTS, MASTER_GAIN_DB, PRESETS, PROFILE

SR = 48000
SLOT, ANCHOR = 1.0, 0.35
FPS = 10


def _uses(kind):
    out = []
    for ev, p in PRESETS.items():
        if p is None: continue
        kinds = [k for k, _ in p] if isinstance(p, list) else [p[0]]
        if kind in kinds: out.append(ev)
    return out


def _bank_items(folder):
    origin = json.loads((Path(folder) / 'ORIGIN.json').read_text(encoding='utf-8')); vet = B.vetoed(folder)
    items = []
    for kind in B.RECIPE:
        for name in sorted((n for n in origin if n.rsplit('_', 1)[0] == kind), key=lambda s: int(s.rsplit('_', 1)[1])):
            y, pk = B.sample(name, folder)
            if kind == 'typing': y, pk = y[:int(2.5 * SR)].copy(), int(0.1 * SR); y[-4800:] *= np.linspace(1, 0, 4800)
            src = 'grabacion CC0' if origin[name].startswith('cc0:') else 'sintetizado'
            items.append(dict(label=name, kind=kind, y=y, pk=pk, db=PROFILE[kind]['db'], origin=src, events=_uses(kind),
                              state='VETADO' if name in vet else ''))
    return items


def _event_items(folder):
    items = []
    for ev, (use, p) in EVENTS.items():
        if p is None:
            items.append(dict(label=ev, kind='-', y=None, pk=0, db=0, origin='silencio por diseno', events=[use], state='')); continue
        st, rep = E.mix([{'t': 0.5, 'event': ev, 'dur': 1.2}], 2.2, folder=folder, seed=3)
        y = st.mean(1) / np.float32(10 ** (MASTER_GAIN_DB / 20))                 # back to 'profile 0 dB': build adds the gain once
        live = np.where(np.abs(y) > np.abs(y).max() * 10 ** (-70 / 20))[0]
        if len(live): y = y[:min(len(y), live[-1] + int(0.05 * SR))]           # no dead air after the sound
        files = ' + '.join(s['file'] for s in rep['placed'])
        items.append(dict(label=ev, kind='evento', y=y, pk=int(0.5 * SR), db=0, origin=files, events=[use], state='', premixed=True))
    return items


DEMO = [  # a chat that ends in a booking: what a scene emits, before thinning
    (0.30, 'notify', {}), (0.90, 'message_in', {}), (1.25, 'typing', {'dur': 1.1}), (2.45, 'message_out', {}),
    (2.50, 'pop', {}), (2.55, 'pop', {}), (3.10, 'message_in', {}), (3.70, 'tap', {}), (4.00, 'card_land', {}),
    (4.05, 'whoosh', {}), (4.60, 'tick', {}), (4.75, 'tick', {}), (4.90, 'tick', {}), (5.05, 'tick', {}),
    (5.70, 'success', {}), (6.6, 'hover', {}),
]


def build(out, folder=B.BANK, video=True, log=print):
    out = Path(out); out.parent.mkdir(parents=True, exist_ok=True)
    items = _bank_items(folder) + _event_items(folder)
    slots = []; t = 0.0
    for it in items:
        L = 0.0 if it['y'] is None else len(it['y']) / SR - it['pk'] / SR
        d = max(SLOT, round(ANCHOR + L + 0.3, 1)); slots.append((t, d)); t += d
    demo_t = t; demo_d = 7.5; total = t + demo_d + 0.5
    st = np.zeros((int(total * SR) + SR, 2), np.float32)
    for it, (t0, d) in zip(items, slots):
        if it['y'] is None: continue
        g = 10 ** (it['db'] / 20) * np.cos(np.pi / 4)
        a = int((t0 + ANCHOR) * SR) - it['pk']; y = it['y'] * np.float32(g)
        st[max(0, a):a + len(y)] += y[max(0, -a):, None]
    st = st[:int(total * SR)]
    st, _ = E.master(st)
    demo, rep = E.mix([{'t': tt, 'event': ev, **kw} for tt, ev, kw in DEMO], demo_d, folder=folder, seed=5)
    i = int(demo_t * SR); st[i:i + len(demo)] += demo[:len(st) - i]
    wav = out.with_suffix('.wav'); _write(wav, st)
    lines = [f'Muestrario de sonidos de Reel Studio: {sum(1 for it in items if it["kind"] not in ("evento", "-"))} sonidos del banco, '
             f'{len(EVENTS)} eventos y una escena de prueba. Duracion {total:.1f} s.',
             f'Cada sonido suena solo, en su casillero; el golpe cae a los {ANCHOR:.2f} s del casillero, al nivel que tiene en un video '
             f'(perfil de su tipo + ganancia fija del master {MASTER_GAIN_DB:+.0f} dB, techo -1,5 dBTP).',
             'Para descartar uno: python -m studio sound veto <sonido>   (ej.: python -m studio sound veto pop_3)',
             'Para devolverlo: python -m studio sound unveto pop_3. El veto queda en studio/sound/bank/VETOED.json.', '',
             '  n    segundo  sonido           eventos que lo usan / uso                     origen']
    rows = []
    for k, (it, (t0, d)) in enumerate(zip(items, slots), 1):
        if k == 1: lines.append('--- 1. el banco: cada variacion ---')
        if it['kind'] == 'evento' and items[k - 2]['kind'] != 'evento' and items[k - 2]['kind'] != '-': lines.append('--- 2. los eventos: lo que suena para cada uno ---')
        ev = ', '.join(it['events']) if it['kind'] != 'evento' and it['kind'] != '-' else it['events'][0]
        lines.append(f'{k:>3}  {t0 + ANCHOR:7.2f} s  {it["label"]:<16} {ev[:44]:<45} {it["origin"]}{"  " + it["state"] if it["state"] else ""}')
        rows.append(dict(n=k, second=round(t0 + ANCHOR, 2), sound=it['label'], events=it['events'], origin=it['origin'], state=it['state']))
    lines.append(f'--- 3. escena de prueba desde {demo_t:.1f} s: notificacion, mensaje, tecleo, respuesta, tarjeta, checks, exito ---')
    for r, typ, tt in rep['thinning']: lines.append(f'      raleo: {typ} a {demo_t + tt:.2f} s -> {r}')
    (out.with_suffix('.txt')).write_text('\n'.join(lines) + '\n', encoding='utf-8')
    (out.with_suffix('.json')).write_text(json.dumps(rows, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    log(f'reel: {len(items)} slots + demo, {total:.1f} s -> {wav}')
    if video: _video(out, items, slots, demo_t, total, wav)
    return {'wav': str(wav), 'txt': str(out.with_suffix('.txt')), 'seconds': round(total, 1), 'slots': len(items)}


def _write(path, st):
    from ..sfx import write_wav24
    write_wav24(path, st)


def _card(img_path, big, name, sub, origin, state, W=1280, H=720):
    from PIL import Image, ImageDraw, ImageFont
    font = str(Path(__file__).resolve().parents[2] / 'vendor' / 'fonts' / 'Inter.ttf')
    im = Image.new('RGB', (W, H), (14, 15, 20)); d = ImageDraw.Draw(im)
    F = lambda s: ImageFont.truetype(font, s)
    d.text((W // 2, 250), big, fill=(240, 240, 245), font=F(170), anchor='mm')
    d.text((W // 2, 420), name, fill=(255, 210, 90) if not state else (235, 90, 90), font=F(56), anchor='mm')
    d.text((W // 2, 500), sub[:70], fill=(170, 175, 185), font=F(30), anchor='mm')
    d.text((W // 2, 560), origin[:80] + (f'  ·  {state}' if state else ''), fill=(110, 115, 125), font=F(24), anchor='mm')
    im.save(img_path)


def _video(out, items, slots, demo_t, total, wav):
    tmp = Path(tempfile.mkdtemp(prefix='rs_reel_'))
    try:
        lst = []
        for k, (it, (t0, d)) in enumerate(zip(items, slots), 1):
            p = tmp / f'{k:04d}.png'
            sub = ', '.join(it['events']) if it['kind'] not in ('evento', '-') else it['events'][0]
            _card(p, str(k), it['label'], sub, it['origin'], it['state'])
            lst.append((p, d))
        p = tmp / 'demo.png'; _card(p, 'escena', 'escena de prueba', 'chat -> respuesta -> tarjeta -> checks -> exito', 'motor completo: presets + raleo + master', '')
        lst.append((p, total - demo_t))
        with open(tmp / 'list.txt', 'w') as f:
            for p, d in lst: f.write(f"file '{p}'\nduration {d:.3f}\n")
            f.write(f"file '{lst[-1][0]}'\n")
        mp4 = out.with_suffix('.mp4')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(tmp / 'list.txt'), '-i', str(wav),
                        '-map', '0:v', '-map', '1:a', '-r', str(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-crf', '28',
                        '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', f'{total:.3f}', '-movflags', '+faststart', str(mp4)], check=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ================================================================== before / after
FAMILIES = [
    ('interaccion', ['click', 'tap', 'tick', 'toggle_on', 'toggle_off']),
    ('algo aparece', ['pop', 'pop_soft', 'bubble', 'drip', 'reveal', 'shutter']),
    ('mensajes y llamadas', ['send', 'notify', 'ring', 'answer']),
    ('objetos', ['card', 'paper', 'pick', 'drop', 'stamp', 'knock']),
    ('resultados', ['success', 'error', 'scan', 'mallet', 'chime', 'glitch']),
    ('movimiento', ['whip', 'swish', 'whoosh', 'swoosh_up', 'swoosh_down', 'whoosh_thump']),
    ('cine', ['impact', 'cut_hit', 'sub_drop', 'riser', 'swell']),
]
PRE, POST, GAP = 0.3, 0.25, 0.5


def _takes_of(kind, folder):
    names = [p.stem for p in Path(folder).glob(f'{kind}_*.wav') if p.stem.rsplit('_', 1)[0] == kind]
    return sorted(names, key=lambda s: int(s.rsplit('_', 1)[1]))


def compare(out, before, after=B.BANK, video=True, log=print):
    """The rebuilt bank against the one before it, by ear: per family, per type, its takes BEFORE and then AFTER, each
    alone at the level it has in a video, its name on screen; an index (.txt) with every second and, per type, what
    the measurements say (studio/sound/audit.py). The types left as they were (recorded keys and typing) are listed."""
    from . import audit as A
    out = Path(out); out.parent.mkdir(parents=True, exist_ok=True)
    ra, rb = A.audit(before), A.audit(after)
    items, t = [], 0.0; vet = B.vetoed(after)
    for fam, kinds in FAMILIES:
        for kind in kinds:
            for tag, folder in (('ANTES', before), ('DESPUES', after)):
                for name in _takes_of(kind, folder):
                    y, pk = B.sample(name, folder)
                    pre = max(PRE, pk / SR + 0.05); d = pre + (len(y) - pk) / SR + POST
                    items.append(dict(t=t, d=d, at=t + pre, y=y, pk=pk, kind=kind, name=name, tag=tag, family=fam,
                                      state='VETADO' if tag == 'DESPUES' and name in vet else ''))
                    t += d
                t += GAP
    total = t + 0.5
    st = np.zeros((int(total * SR) + SR, 2), np.float32)
    for it in items:
        g = 10 ** (PROFILE[it['kind']]['db'] / 20) * np.cos(np.pi / 4)
        a = int(round(it['at'] * SR)) - it['pk']; y = it['y'] * np.float32(g)
        st[max(0, a):a + len(y)] += y[max(0, -a):, None]
    st, _ = E.master(st[:int(total * SR)])
    wav = out.with_suffix('.wav'); _write(wav, st)
    pk_b, pk_a = ra['per_kind'], rb['per_kind']
    lines = [f'Sonidos rehechos de Reel Studio: antes y despues. {sum(1 for i in items if i["tag"] == "DESPUES")} sonidos nuevos '
             f'({len({i["kind"] for i in items})} tipos) contra los {sum(1 for i in items if i["tag"] == "ANTES")} de antes. Duracion {total:.1f} s.',
             'Cada tipo suena primero como era (ANTES, todas sus variaciones) y despues como es ahora (DESPUES), cada sonido solo,',
             f'al nivel que tiene en un video (perfil de su tipo + ganancia fija del master {MASTER_GAIN_DB:+.0f} dB, techo -1,5 dBTP).',
             'Para descartar uno de los nuevos: python -m studio sound veto <sonido>   (ej.: python -m studio sound veto whoosh_3)',
             'Para devolverlo: python -m studio sound unveto whoosh_3.',
             'Sin cambios (ya eran grabaciones CC0 reales): key_1..5 y la cama de tecleo typing_1.',
             '"real" = distancia a los sonidos reales del mismo tipo (0 = indistinguible; entre sonidos reales del mismo tipo la media es '
             f'{A.ceiling()["distance"]}); "suena a" = el tipo de los sonidos reales mas parecidos.', '']
    cur = None
    for it in items:
        if (it['family'], it['kind']) != cur:
            cur = (it['family'], it['kind']); b, a = pk_b.get(it['kind'], {}), pk_a.get(it['kind'], {})
            lines.append(f'--- {it["family"]} / {it["kind"]}: real {b.get("distance")} -> {a.get("distance")} · '
                         f'suena a {", ".join(b.get("reads", []))} -> {", ".join(a.get("reads", []))} · '
                         f'en su familia {b.get("family", 0)}/{b.get("n", 0)} -> {a.get("family", 0)}/{a.get("n", 0)}')
        lines.append(f'   {it["at"]:7.2f} s  {it["tag"]:<8} {it["name"]:<16}{"  " + it["state"] if it["state"] else ""}')
    (out.with_suffix('.txt')).write_text('\n'.join(lines) + '\n', encoding='utf-8')
    log(f'compare reel: {len(items)} sounds, {total:.1f} s -> {wav}')
    if video: _compare_video(out, items, total, wav)
    return {'wav': str(wav), 'txt': str(out.with_suffix('.txt')), 'seconds': round(total, 1), 'sounds': len(items)}


def _compare_card(img_path, it, W=1280, H=720):
    from PIL import Image, ImageDraw, ImageFont
    font = str(Path(__file__).resolve().parents[2] / 'vendor' / 'fonts' / 'Inter.ttf')
    im = Image.new('RGB', (W, H), (14, 15, 20)); d = ImageDraw.Draw(im)
    F = lambda s: ImageFont.truetype(font, s)
    after = it['tag'] == 'DESPUES'
    d.text((W // 2, 150), it['family'], fill=(150, 155, 165), font=F(34), anchor='mm')
    d.text((W // 2, 300), it['kind'], fill=(240, 240, 245), font=F(120), anchor='mm')
    d.text((W // 2, 450), it['tag'], fill=(120, 210, 140) if after else (210, 150, 90), font=F(64), anchor='mm')
    d.text((W // 2, 550), it['name'] + (f'  ·  {it["state"]}' if it['state'] else ''), fill=(255, 210, 90) if not it['state'] else (235, 90, 90), font=F(40), anchor='mm')
    im.save(img_path)


def _compare_video(out, items, total, wav):
    tmp = Path(tempfile.mkdtemp(prefix='rs_reel_'))
    try:
        lst = []
        for k, it in enumerate(items):
            p = tmp / f'{k:04d}.png'; _compare_card(p, it)
            nxt = items[k + 1]['t'] if k + 1 < len(items) else total
            lst.append((p, nxt - it['t'] if k else nxt))
        with open(tmp / 'list.txt', 'w') as f:
            for p, d in lst: f.write(f"file '{p}'\nduration {d:.3f}\n")
            f.write(f"file '{lst[-1][0]}'\n")
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(tmp / 'list.txt'), '-i', str(wav),
                        '-map', '0:v', '-map', '1:a', '-r', str(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-crf', '28',
                        '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', f'{total:.3f}', '-movflags', '+faststart',
                        str(out.with_suffix('.mp4'))], check=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
