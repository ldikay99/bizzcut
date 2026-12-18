#!/usr/bin/env python3
"""Oído: escuchar un reel como un diseñador de sonido. Separa, reconoce cada efecto, lo busca en las librerías,
arma la mezcla al mismo nivel que la referencia y compara.

  oido.py separa   <video|audio> <carpeta>     Demucs: voz/coro (voz.wav), sin_voz.wav, bateria.wav, bajo.wav, otros.wav
  oido.py escucha  <audio> [--hoja h.png] [--json e.json]
                   cada sonido: tiempo, forma (golpe / crece / cola), qué es (whoosh, riser, impacto, click, pop,
                   brillo, glitch...), banda, nivel sobre el fondo y duración
  oido.py indexa   [carpetas ...]              huella de cada sonido de tus librerías (una vez, ~10 min; caché en ~/.cache/bizzcut/oido)
  oido.py parecido <audio> --desde s --hasta s [--top 8]    los sonidos de las librerías más parecidos a ese trozo
  oido.py busca    whoosh grave                 buscar por palabras en nombre y carpeta
  oido.py receta   <referencia> --carpeta dir   separa + escucha + para cada efecto los 5 más parecidos → receta.json
  oido.py disena   <cues.json> <ref_sin_voz.wav> <receta.json>   cues atados a la imagen: por cada uno, el sonido de
                   su familia (whoosh, click, impacto...) más parecido al trozo de la referencia, a su nivel
  oido.py mezcla   <receta.json> <salida.wav> [--dur s]     pone el elegido de cada efecto en su tiempo, al nivel medido
  oido.py compara  <nuestro> <referencia> [--hoja c.png]   bandas, cresta, densidad, acentos que faltan y espectrogramas

La huella no necesita modelos: espectro mel del ataque, cuerpo y cola + forma de la envolvente + movimiento del brillo
(sube/baja) + duración y ruido. Entorno: ~/.cache/bizzcut/oido/bin/python (torch CPU, demucs, librosa, soundfile).
"""
import argparse, json, os, re, subprocess, sys, tempfile, time
from pathlib import Path
import numpy as np

CASA = Path(os.path.expanduser(os.environ.get('BIZZCUT_OIDO', '~/.cache/bizzcut/oido')))
INDICE = CASA / 'huellas.npz'
SR = 44100
KIT = Path(__file__).resolve().parents[1]
LIBRERIAS = ['/media/dikay/Archivos/Sounds', '/media/dikay/Archivos/Samples & Pressets', str(KIT / 'sonidos')]
# lo que no sirve como efecto de edición (armas de fuego, tablas de sintes, instrumentos sueltos, música, loops)
FUERA = re.compile(r'(assault weapons|guns bundle|wavetable|tables|basslines|/instruments|/fuentes/|/musica/|/muestras/|__macosx|loops?/|drum ?loops|/vocals?/|acapella)', re.I)
SOLO_FX = re.compile(r'(fx|sfx|transition|riser|impact|whoosh|sweep|downlift|uplift|hit|boom|glitch|noise|swell|reverse|ui)', re.I)


def log(*a): print(*a, file=sys.stderr, flush=True)


def cargar(ruta, desde=None, hasta=None, sr=SR, mono=True):
    cmd = ['ffmpeg', '-v', 'error']
    if desde: cmd += ['-ss', f'{desde:.3f}']
    if hasta: cmd += ['-t', f'{hasta - (desde or 0):.3f}']
    cmd += ['-i', str(ruta), '-vn', '-ac', '1' if mono else '2', '-ar', str(sr), '-f', 'f32le', '-']
    x = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).copy()
    return x if mono else x.reshape(-1, 2)


def db(x): return 20 * np.log10(np.maximum(x, 1e-9))


# ---------- separar ----------
def separa(medio, carpeta):
    import torch, soundfile as sf
    from demucs.pretrained import get_model
    from demucs.apply import apply_model
    carpeta = Path(carpeta); carpeta.mkdir(parents=True, exist_ok=True)
    m = get_model('htdemucs'); m.eval()
    x = cargar(medio, sr=m.samplerate, mono=False).T.copy()
    ref = x.mean(0); x = (x - ref.mean()) / (ref.std() + 1e-8)
    t0 = time.time()
    with torch.no_grad():
        s = apply_model(m, torch.from_numpy(x)[None], device='cpu', split=True, overlap=.25, progress=False)[0].numpy()
    s = s * (ref.std() + 1e-8) + ref.mean()
    n = dict(zip(m.sources, s))
    out = {'voz': n['vocals'], 'bateria': n['drums'], 'bajo': n['bass'], 'otros': n['other'], 'sin_voz': n['drums'] + n['bass'] + n['other']}
    for k, v in out.items(): sf.write(carpeta / f'{k}.wav', v.T, m.samplerate)
    log(f'separado en {time.time() - t0:.0f} s → {carpeta}/ (voz = voz o coro/pads; sin_voz = efectos + resto)')
    return carpeta


# ---------- huella (sin modelos) ----------
_MEL = None
def _mel():
    global _MEL
    if _MEL is None:
        n_fft, n = 2048, 48
        f = np.fft.rfftfreq(n_fft, 1 / SR); mel = lambda h: 2595 * np.log10(1 + h / 700)
        pts = 700 * (10 ** (np.linspace(mel(30), mel(18000), n + 2) / 2595) - 1)
        F = np.zeros((n, len(f)), np.float32)
        for i in range(n):
            a, b, c = pts[i], pts[i + 1], pts[i + 2]
            F[i] = np.clip(np.minimum((f - a) / (b - a), (c - f) / (c - b)), 0, None)
        _MEL = (n_fft, F, f)
    return _MEL


def espectro(x, hop=441):
    n_fft, F, f = _mel()
    if len(x) < n_fft: x = np.pad(x, (0, n_fft - len(x)))
    idx = np.arange(0, len(x) - n_fft + 1, hop)
    fr = np.stack([x[i:i + n_fft] for i in idx]) * np.hanning(n_fft)
    P = np.abs(np.fft.rfft(fr, axis=1)) ** 2
    return P, F, f


def huella(x):
    """Timbre de ataque, cuerpo y cola (mel 48) + envolvente (24) + brillo en el tiempo (12) + duración y ruido."""
    x = x[:SR * 4]
    if len(x) < SR // 50: return None
    P, F, f = espectro(x)
    M = np.log(P @ F.T + 1e-10)
    e = P.sum(1); edb = 10 * np.log10(e + 1e-12)
    vivos = np.where(edb > edb.max() - 40)[0]
    if len(vivos) < 2: return None
    a, z = vivos[0], vivos[-1] + 1; M, e, P = M[a:z], e[a:z], P[a:z]
    n = len(M); pk = int(np.argmax(e)); c = max(n // 3, 1)
    tramos = [M[:pk + 1], M[pk:pk + c], M[pk + c:] if pk + c < n else M[-1:]]
    tim = []
    for t in tramos:
        v = t.mean(0); v = v - v.mean(); tim.append(v / (np.linalg.norm(v) + 1e-9))
    env = np.interp(np.linspace(0, n - 1, 24), np.arange(n), 10 * np.log10(e + 1e-12)); env = env - env.max()
    env = np.clip(env, -40, 0) / 40 + 1
    cen = (P * f).sum(1) / (P.sum(1) + 1e-12)
    cen = np.interp(np.linspace(0, n - 1, 12), np.arange(n), np.log2(cen + 20)); cen = cen - cen.mean()
    plano = np.exp(np.log(P + 1e-12).mean(1)) / (P.mean(1) + 1e-12)
    dur = np.log2(n / 100 + .05)
    v = np.concatenate([tim[0] * .9, tim[1] * 1.0, tim[2] * .6, (env - env.mean()) * .45, cen * .35, [dur * .25, float(plano.mean()) * 1.5]])
    return (v / (np.linalg.norm(v) + 1e-9)).astype(np.float32)


# ---------- escuchar ----------
def eventos(x, sr=SR, sens=6.0):
    """Cada sonido: arranque, pico, final, forma, qué es y medidas. Pasos de 10 ms; flujo espectral para ataques
    y subidas de envolvente para risers/whooshes; piso móvil (la música o el coro suben el fondo)."""
    hop = sr // 100
    P, F, f = espectro(x, hop)
    M = np.log(P @ F.T + 1e-10)
    flujo = np.r_[0, np.clip(np.diff(M, axis=0), 0, None).sum(1)]
    flujo = (flujo - np.median(flujo)) / (np.percentile(flujo, 95) - np.median(flujo) + 1e-9)
    env = 10 * np.log10(P.sum(1) + 1e-12); env = env - env.max() + db(np.abs(x).max())
    n = len(env); w = 200
    piso = np.array([np.percentile(env[max(0, i - w // 2):i + w // 2], 30) for i in range(n)])
    picos = [k for k in range(2, n - 2) if flujo[k] > .55 and flujo[k] >= flujo[k - 1] and flujo[k] >= flujo[k + 1]]
    for k in range(10, n - 10, 5):
        for L in (15, 40, 80):
            if k - L >= 0 and env[k] - env[k - L] > sens + 3 and env[k] - piso[k] > sens:
                picos.append(k - L); break
    picos = sorted(set(picos)); ev = []; ult = -99
    for j, k in enumerate(picos):
        if k - ult < 8: continue
        sig = next((p for p in picos[j + 1:] if p > k + 8), n)
        tramo = env[k:min(sig, k + 400)]
        if not len(tramo): continue
        pk = k + int(np.argmax(tramo)); pico = env[pk]; sobre = pico - piso[pk]
        if sobre < sens or pico < -50: continue
        ini = k
        while ini > 0 and env[ini - 1] < env[ini] and pk - ini < 150 and env[ini - 1] > piso[pk] + 2: ini -= 1
        fin = pk
        while fin < n - 1 and env[fin] > max(pico - 20, piso[pk] + 3) and fin - pk < 400: fin += 1
        ult = k
        sube = (pk - ini) * 10; dura = (fin - ini) * 10
        seg = P[ini:max(fin, ini + 3)]; s = seg.sum(0); tot = s.sum() + 1e-12
        cen = float((s * f).sum() / tot)
        cen_t = (seg * f).sum(1) / (seg.sum(1) + 1e-12); tc = max(len(cen_t) // 3, 1)
        mov = float(np.log2((cen_t[-tc:].mean() + 20) / (cen_t[:tc].mean() + 20)))
        bandas = {b: float(s[(f >= a) & (f < c)].sum() / tot) for b, (a, c) in
                  {'sub': (0, 80), 'grave': (80, 250), 'medio': (250, 2000), 'agudo': (2000, 8000), 'aire': (8000, 24000)}.items()}
        plano = float((np.exp(np.log(seg + 1e-12).mean(1)) / (seg.mean(1) + 1e-12)).mean())
        fl = flujo[ini:fin] > .5
        micro = int((fl[1:] & ~fl[:-1]).sum()) if fin > ini + 2 else 0
        e = dict(t=round(ini / 100, 2), pico_t=round(pk / 100, 2), fin=round(fin / 100, 2), sube_ms=sube, dura_ms=dura,
                 sobre_fondo_db=round(float(sobre), 1), pico_dbfs=round(float(pico), 1), centro_hz=int(cen),
                 banda=max(bandas, key=bandas.get), brillo_mueve=round(mov, 2), ruido=round(plano, 2), golpecitos=micro)
        e['forma'] = 'crece' if sube >= 120 else ('golpe' if dura < 250 else 'golpe con cola')
        e['es'] = que_es(e, bandas); e['_b'] = bandas
        ev.append(e)
    ev = unir(ev)
    marcar_ritmo(ev, flujo)
    for e in ev: e.pop('_b', None)
    return ev, env, piso


def unir(ev):
    """Varios ataques dentro de un mismo sonido (un impacto con capas, un glitch) son UN efecto."""
    out = []
    for e in ev:
        p = out[-1] if out else None
        if p and e['t'] < p['fin'] - .05 and e['t'] - p['t'] < .35:
            capas = p.get('capas', 1) + 1
            if e['pico_dbfs'] > p['pico_dbfs']:
                for k in ('pico_t', 'pico_dbfs', 'sobre_fondo_db', 'centro_hz', 'banda'): p[k] = e[k]
            p['fin'] = max(p['fin'], e['fin']); p['dura_ms'] = int(round((p['fin'] - p['t']) * 1000))
            p['sube_ms'] = int(round((p['pico_t'] - p['t']) * 1000)); p['capas'] = capas
            if capas >= 3 and p['es'] in ('glitch', 'golpe', 'pop', 'tick', 'click'): p['es'] = 'glitch'
            elif p['es'] == 'glitch' and capas < 3: p['es'] = que_es(dict(p, golpecitos=0), p['_b'])
            continue
        out.append(dict(e))
    return out


def marcar_ritmo(ev, flujo):
    """Golpes que caen en una rejilla regular (el beat de la música) se marcan «ritmo»: no son diseño de sonido."""
    f = flujo - flujo.mean(); ac = np.correlate(f, f, 'full')[len(f) - 1:]
    lo, hi = 25, 110                                   # 0,25-1,1 s entre golpes (55-240 BPM)
    if len(ac) <= hi: return
    P = lo + int(np.argmax(ac[lo:hi])); fuerza = ac[P] / (ac[0] + 1e-9)
    if fuerza < .15: return
    T = P / 100; golpes = [e for e in ev if e['forma'] != 'crece' and e['banda'] in ('sub', 'grave', 'medio')]
    ts = np.array([e['pico_t'] for e in golpes])
    for e in golpes:
        vecinos = sum(np.any(np.abs(ts - (e['pico_t'] + k * T)) < .045) for k in (-2, -1, 1, 2))
        if vecinos >= 3: e['ritmo'] = True; e['es'] = 'ritmo (música)'


def que_es(e, b):
    """Nombre de oficio a partir de la forma (reglas de editor de sonido, sin modelo)."""
    grave = b['sub'] + b['grave']; agudo = b['agudo'] + b['aire']
    if e['golpecitos'] >= 4 and e['dura_ms'] < 900: return 'glitch'
    if e['forma'] == 'crece':
        if e['sube_ms'] >= 600: return 'riser' if e['brillo_mueve'] > -.2 else 'swell'
        if e['brillo_mueve'] < -.5: return 'downlifter'
        return 'whoosh' if e['ruido'] > .08 else 'swell'
    if grave > .55: return 'impacto grave' if e['dura_ms'] > 300 else 'golpe grave'
    if e['dura_ms'] < 90 and agudo > .45: return 'click'
    if e['dura_ms'] < 160: return 'pop' if e['centro_hz'] < 3000 else 'tick'
    if e['ruido'] > .12 and e['brillo_mueve'] < -.3: return 'whoosh (salida)'
    if agudo > .5 and e['dura_ms'] > 400: return 'brillo/shimmer'
    if e['forma'] == 'golpe con cola': return 'impacto' if grave > .3 else 'hit con cola'
    return 'golpe'


def hoja(ruta_audio, ev, sale, dur, titulo=''):
    """Espectrograma con cada sonido marcado: así se VE lo que se oye."""
    from PIL import Image, ImageDraw, ImageFont
    W, H = 1800, 420
    tmp = tempfile.mktemp(suffix='.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(ruta_audio), '-lavfi',
                    f'showspectrumpic=s={W}x{H}:legend=0:scale=log:fscale=log:color=intensity:mode=combined', tmp], check=True)
    im = Image.open(tmp).convert('RGB').resize((W, H)); c = Image.new('RGB', (W, H + 160), (12, 12, 14)); c.paste(im, (0, 30))
    d = ImageDraw.Draw(c)
    try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 12)
    except Exception: f = None
    d.text((8, 8), titulo, fill=(230, 230, 230), font=f)
    for s in range(int(dur) + 1):
        xx = int(s / dur * W); d.line([(xx, H + 30), (xx, H + 36)], fill=(150, 150, 150)); d.text((xx + 2, H + 36), f'{s}s', fill=(150, 150, 150), font=f)
    for i, e in enumerate(ev):
        xx = int(e['t'] / dur * W); col = (255, 140, 60) if e['forma'] == 'crece' else (90, 200, 255)
        d.line([(xx, 30), (xx, H + 30)], fill=col, width=1)
        d.text((xx + 2, H + 56 + (i % 5) * 19), e.get('es', e['forma']), fill=col, font=f)
    c.save(sale); os.remove(tmp)


def texto_eventos(ev):
    return '\n'.join(f"{e['t']:6.2f}s  {e['es']:16s} {e['forma']:14s} {e['banda']:6s} {e['centro_hz']:5d} Hz  "
                     f"+{e['sobre_fondo_db']:4.1f} dB  {e['pico_dbfs']:6.1f} dBFS  {e['dura_ms']:4d} ms" for e in ev)


def escucha(ruta, sale_hoja=None, sale_json=None, sens=6.0):
    x = cargar(ruta); dur = len(x) / SR
    ev, env, piso = eventos(x, sens=sens)
    if sale_hoja: hoja(ruta, ev, sale_hoja, dur, f'{Path(ruta).name}: {len(ev)} sonidos en {dur:.1f} s')
    r = dict(archivo=str(ruta), dur=round(dur, 2), sonidos=len(ev), por_segundo=round(len(ev) / dur, 2), eventos=ev)
    if sale_json: Path(sale_json).write_text(json.dumps(r, ensure_ascii=False, indent=1))
    return r


# ---------- índice de librerías ----------
def _uno(r):
    try:
        x = cargar(r, 0, 4)
        if len(x) < SR // 50 or np.abs(x).max() < 1e-4: return None
        h = huella(x)
        return None if h is None else (r, h, len(x) / SR)
    except Exception:
        return None


def candidatos(carpetas):
    out = []
    for c in carpetas:
        for p in Path(c).rglob('*'):
            s = str(p)
            if p.suffix.lower() not in ('.wav', '.aif', '.aiff', '.flac') or FUERA.search(s): continue
            if 'Samples & Pressets' in s and not SOLO_FX.search(s.split('Samples & Pressets')[1]): continue
            out.append(s)
    return out


def indexa(carpetas):
    from multiprocessing import Pool
    CASA.mkdir(parents=True, exist_ok=True)
    viejo = dict(np.load(INDICE, allow_pickle=True)) if INDICE.exists() else None
    hechas = set(viejo['rutas'].tolist()) if viejo else set()
    rutas = [r for r in candidatos(carpetas) if r not in hechas]
    log(f'{len(rutas)} sonidos nuevos por indexar ({len(hechas)} ya estaban)')
    R = list(viejo['rutas']) if viejo else []; H = [viejo['h']] if viejo else []; D = list(viejo['dur']) if viejo else []
    t0 = time.time(); nuevos = []
    with Pool(max(os.cpu_count() - 2, 2)) as pool:
        for i, res in enumerate(pool.imap_unordered(_uno, rutas, chunksize=16)):
            if res: nuevos.append(res)
            if (i + 1) % 500 == 0:
                v = (i + 1) / (time.time() - t0); log(f'  {i + 1}/{len(rutas)} ({100 * (i + 1) / len(rutas):.0f} %, quedan ~{(len(rutas) - i - 1) / v / 60:.1f} min)')
    if nuevos:
        R += [n[0] for n in nuevos]; H.append(np.stack([n[1] for n in nuevos])); D += [n[2] for n in nuevos]
    np.savez(INDICE, rutas=np.array(R), h=np.concatenate(H), dur=np.array(D))
    log(f'índice: {len(R)} sonidos → {INDICE} ({time.time() - t0:.0f} s)')


def _indice():
    if not INDICE.exists(): sys.exit('Falta el índice: corre «oido.py indexa» una vez')
    z = np.load(INDICE, allow_pickle=True); return z['rutas'], z['h'].astype(np.float32), z['dur']


def _top(q, rutas, H, dur, top, dur_obj=None, evitar=()):
    s = H @ q
    if dur_obj: s = s - .08 * np.abs(np.log2((dur + .05) / (dur_obj + .05)))   # duración parecida
    out = []; por_carpeta = {}
    for i in np.argsort(-s):
        r = str(rutas[i]); c = str(Path(r).parent)
        if r in evitar or por_carpeta.get(c, 0) >= 2: continue   # variedad: máximo 2 por carpeta
        por_carpeta[c] = por_carpeta.get(c, 0) + 1
        out.append((round(float(s[i]), 3), r))
        if len(out) >= top: break
    return out


def parecido(ruta, desde, hasta, top=8):
    rutas, H, dur = _indice(); x = cargar(ruta, desde, hasta); q = huella(x)
    return _top(q, rutas, H, dur, top, len(x) / SR)


def busca(palabras, top=15):
    rutas, H, dur = _indice(); ps = [p.lower() for p in palabras]
    hits = [(sum(p in r.lower() for p in ps), str(r)) for r in rutas]
    return sorted([h for h in hits if h[0] > 0], key=lambda h: -h[0])[:top]


# ---------- mezclar ----------
def mezcla(receta, sale, dur=None):
    """Cada efecto con «usar» va a su tiempo: el pico del sonido cae en el pico del original y al mismo nivel (dBFS).
    Campos opcionales por efecto: db (ajuste), largo (s), mover_ms, pan (-1..1), quitar; para camas y ambientes:
    ancla «inicio» (empieza en t en vez de poner ahí el pico), desde_s (salta el arranque del archivo), entra_s y sale_s (fundidos)."""
    import soundfile as sf
    r = json.loads(Path(receta).read_text())
    dur = dur or r['dur']; out = np.zeros((int(dur * SR) + SR, 2), np.float32)
    for e in r['eventos']:
        if e.get('quitar') or not e.get('usar'): continue
        x = cargar(e['usar'], mono=False)
        if e.get('desde_s'): x = x[int(e['desde_s'] * SR):]
        x = x[:int((e.get('largo') or max(e['dura_ms'] / 1000 * 1.6, .25)) * SR)].copy()
        fade = min(int(e.get('sale_s', .08) * SR), len(x) // 2)
        if fade > 0: x[-fade:] *= np.linspace(1, 0, fade)[:, None]
        if e.get('entra_s'): fi = min(int(e['entra_s'] * SR), len(x) // 2); x[:fi] *= np.linspace(0, 1, fi)[:, None]
        pk = 0 if e.get('ancla') == 'inicio' else int(np.argmax(np.abs(x).mean(1)))
        t0 = int(e['pico_t'] * SR) - pk + int(e.get('mover_ms', 0) * SR / 1000)
        if t0 < 0: x = x[-t0:]; t0 = 0
        x = x * 10 ** ((e['pico_dbfs'] + e.get('db', 0) - db(np.abs(x).max() + 1e-9)) / 20)
        if e.get('pan'): p = e['pan']; x = x * np.array([min(1, 1 - p), min(1, 1 + p)])
        m = min(len(x), len(out) - t0)
        if m > 0: out[t0:t0 + m] += x[:m]
    out = out[:int(dur * SR)]
    pk = np.abs(out).max()
    if pk > .89: out *= .89 / pk
    sf.write(sale, out, SR)
    log(f'mezcla → {sale} (pico {db(np.abs(out).max()):.1f} dBFS)')


# ---------- comparar ----------
def perfil(x):
    S = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2; fr = np.fft.rfftfreq(len(x), 1 / SR); tot = S.sum() + 1e-12
    bandas = {b: round(10 * np.log10(S[(fr >= a) & (fr < c)].sum() / tot + 1e-12), 1) for b, (a, c) in
              {'sub <80': (0, 80), 'grave 80-250': (80, 250), 'medio 250-2k': (250, 2000), 'agudo 2-8k': (2000, 8000), 'aire >8k': (8000, 24000)}.items()}
    seg = [round(float(db(np.sqrt((x[i:i + SR] ** 2).mean() + 1e-12))), 1) for i in range(0, len(x) - SR // 2, SR)]
    return dict(rms_db=round(float(db(np.sqrt((x ** 2).mean()))), 1), pico_dbfs=round(float(db(np.abs(x).max())), 1),
                cresta_db=round(float(db(np.abs(x).max()) - db(np.sqrt((x ** 2).mean()))), 1), bandas_db=bandas, rms_por_segundo=seg)


def compara(nuestro, ref, sale_hoja=None):
    a, b = cargar(nuestro), cargar(ref)
    pa, pb = perfil(a), perfil(b)
    ea, _, _ = eventos(a); eb, _, _ = eventos(b)
    out = dict(nuestro=pa, referencia=pb, sonidos_por_segundo=dict(nuestro=round(len(ea) / (len(a) / SR), 2), referencia=round(len(eb) / (len(b) / SR), 2)))
    consejos = []
    for k in pa['bandas_db']:
        d = pa['bandas_db'][k] - pb['bandas_db'][k]
        if abs(d) >= 3: consejos.append(f"{k}: {'+' if d > 0 else ''}{d:.1f} dB frente a la referencia → {'baja' if d > 0 else 'sube'} esa banda")
    if pa['cresta_db'] - pb['cresta_db'] > 4: consejos.append('más picudo que la referencia: comprime o limita más')
    if pb['cresta_db'] - pa['cresta_db'] > 4: consejos.append('más aplastado que la referencia: deja respirar los golpes')
    ra, rb = out['sonidos_por_segundo']['nuestro'], out['sonidos_por_segundo']['referencia']
    if ra < rb * .7: consejos.append(f'pocos sonidos: {ra}/s contra {rb}/s (faltan acentos)')
    if ra > rb * 1.4: consejos.append(f'demasiados sonidos: {ra}/s contra {rb}/s (limpia)')
    out['faltan_en'] = [e['pico_t'] for e in eb if not any(abs(e['pico_t'] - f['pico_t']) < .08 for f in ea)]
    out['sobran_en'] = [e['pico_t'] for e in ea if not any(abs(e['pico_t'] - f['pico_t']) < .08 for f in eb)]
    if out['faltan_en']: consejos.append(f"{len(out['faltan_en'])} acentos de la referencia sin pareja a ±80 ms")
    out['consejos'] = consejos
    if sale_hoja:
        from PIL import Image
        t1, t2 = tempfile.mktemp(suffix='.png'), tempfile.mktemp(suffix='.png')
        hoja(ref, eb, t2, len(b) / SR, 'REFERENCIA: ' + Path(ref).name); hoja(nuestro, ea, t1, len(a) / SR, 'NUESTRO: ' + Path(nuestro).name)
        i1, i2 = Image.open(t1), Image.open(t2); c = Image.new('RGB', (i1.width, i1.height + i2.height)); c.paste(i2, (0, 0)); c.paste(i1, (0, i2.height)); c.save(sale_hoja)
        os.remove(t1); os.remove(t2)
    return out


FAMILIAS = {   # palabras COMPLETAS del nombre o la carpeta (las librerías nombran bien sus sonidos)
    'whoosh': r'\b(whoosh\w*|swoosh\w*|swish\w*|swipes?|swoop|swift\w*|rush|fly ?by|pass ?by|transition|whip)\b',
    'whoosh_aire': r'\b(whoosh\w*|swoosh\w*|swish\w*|air|airy|wind|breath\w*|soplo|shimmer)\b',
    'riser': r'\b(risers?|rise|rising|uplift\w*|build ?up|swells?|reverse\w*|sweep up)\b',
    'downlifter': r'\b(downlift\w*|down ?sweep|falls?|drop)\b',
    'impacto': r'\b(impacts?|hits?|boom|slam|thud|punch)\b',
    'sub': r'\b(sub|sub ?bass|boom|808|sub ?drop|bass ?hit|low ?hit)\b',
    'glitch': r'\b(glitch\w*|stutter|digital|bitcrush\w*|data|error|zap|static)\b',
    'click': r'\b(clicks?|ticks?|taps?|buttons?|select|mouse|switch)\b',
    'pop': r'\b(pops?|bubbles?|appear\w*|blips?|bloop|plop)\b',
    'brillo': r'\b(sparkle\w*|shimmer\w*|twinkle\w*|magic|chimes?|glitter|bells?|reward|positive|stars?|unlock)\b',
    'texto': r'\b(typing|keyboard|typewriter|teclado|keys)\b',
    'cuenta': r'\b(coins?|cash|money ?pot|counter|count|bling|monedas?|caja)\b',
    'flash': r'\b(flash|camera|shutter|obturador|flare|burst)\b',
}
# en piezas de edición no van armas, criaturas, voces ni foley de roces (sus nombres engañan a la búsqueda)
NO_EDICION = re.compile(r'(weapon|gun|rifle|shotgun|pistol|crossbow|arrow|blade|sword|melee|monster|beast|creature|alien|vox|vocal|'
                        r'creak|scrape|\brub|footstep|/pasos/|growl|scream|gore|blood|chop|liquid|mutate organic|battering|medieval|slimy|treasure chest)', re.I)


def _palabras(r, carpeta=False):
    p = Path(r); return re.sub(r'[_\-\.\(\)\[\]\d]+', ' ', (f'{p.parent.name} ' if carpeta else '') + p.stem).lower()


def disena(cues_json, ref_audio, sale):
    """Diseño por cues: cada cue dice CUÁNDO (pico_t), QUÉ familia y qué trozo de la referencia imitar (desde/hasta).
    El oído mide el trozo (nivel y huella) y elige el sonido más parecido DENTRO de la familia, sin repetir."""
    cues = json.loads(Path(cues_json).read_text())
    rutas, H, dur = _indice(); x = cargar(ref_audio); usados = set(); low = np.array([r.lower() for r in rutas])
    for c in cues['cues']:
        a, b = c.get('desde', c['t'] - .05), c.get('hasta', c['t'] + .4)
        tro = x[int(a * SR):int(b * SR)]
        env = db(np.sqrt(np.convolve(tro ** 2, np.ones(441) / 441, 'same')[::441] + 1e-12)) if len(tro) > 441 else np.array([-60.])
        # nivel medido en la referencia, acotado: sin_voz también trae música, así que un efecto tapado mide de menos
        c.setdefault('pico_t', c['t']); c.setdefault('pico_dbfs', round(float(np.clip(env.max(), -18, -3)), 1)); c.setdefault('dura_ms', int((b - a) * 1000))
        if c.get('usar'): usados.add(c['usar']); continue
        fam = re.compile(FAMILIAS.get(c['familia'], c['familia']), re.I)
        vale = np.array([bool(c.get('permitir')) or not NO_EDICION.search(r) for r in low])
        mask = np.array([bool(fam.search(_palabras(r))) for r in low]) & vale          # primero por el nombre del archivo
        if mask.sum() < 10: mask = np.array([bool(fam.search(_palabras(r, True))) for r in low]) & vale   # y si faltan, su carpeta
        if c.get('evitar'): mask &= ~np.array([bool(re.search(c['evitar'], r, re.I)) for r in low])
        if not mask.any(): log(f"  {c['t']}: nada en la familia {c['familia']}"); continue
        q = huella(tro)
        s = (H @ q) if q is not None else np.zeros(len(rutas))
        s = s - .08 * np.abs(np.log2((dur + .05) / ((b - a) + .05)))
        s[~mask] = -9; s[[r in usados for r in rutas]] -= .5
        o = np.argsort(-s)[:5]
        c['parecidos'] = [(round(float(s[i]), 3), str(rutas[i])) for i in o]
        c['usar'] = c['parecidos'][0][1]; usados.add(c['usar'])
    r = dict(dur=cues.get('dur', len(x) / SR), eventos=cues['cues'])
    Path(sale).write_text(json.dumps(r, ensure_ascii=False, indent=1))
    for c in cues['cues']:
        log(f"{c['t']:6.2f}s {c['familia']:10s} {c['pico_dbfs']:6.1f} dBFS  → {Path(c.get('usar', '-')).name}")
    return r


def receta(ref, carpeta, top=5, sens=6.0):
    carpeta = Path(carpeta); carpeta.mkdir(parents=True, exist_ok=True)
    if not (carpeta / 'sin_voz.wav').exists(): separa(ref, carpeta)
    r = escucha(carpeta / 'sin_voz.wav', carpeta / 'efectos.png', sens=sens)
    if INDICE.exists():
        rutas, H, dur = _indice(); x = cargar(carpeta / 'sin_voz.wav'); usados = set()
        for e in r['eventos']:
            tro = x[int(e['t'] * SR):int(max(e['fin'], e['t'] + .12) * SR)]
            q = huella(tro)
            if q is None: continue
            e['parecidos'] = _top(q, rutas, H, dur, top, len(tro) / SR, evitar=usados)
            if e['parecidos']: e['usar'] = e['parecidos'][0][1]; usados.add(e['usar'])
    (carpeta / 'receta.json').write_text(json.dumps(r, ensure_ascii=False, indent=1))
    return r


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['separa', 'escucha', 'indexa', 'parecido', 'busca', 'compara', 'receta', 'mezcla', 'disena'])
    ap.add_argument('args', nargs='*'); ap.add_argument('--hoja'); ap.add_argument('--json'); ap.add_argument('--carpeta')
    ap.add_argument('--desde', type=float); ap.add_argument('--hasta', type=float); ap.add_argument('--top', type=int, default=8)
    ap.add_argument('--dur', type=float); ap.add_argument('--sens', type=float, default=6.0)
    a = ap.parse_args()
    if a.cmd == 'separa': separa(a.args[0], a.args[1])
    elif a.cmd == 'escucha':
        r = escucha(a.args[0], a.hoja, a.json, a.sens)
        print(f"{r['sonidos']} sonidos en {r['dur']} s ({r['por_segundo']}/s)\n" + texto_eventos(r['eventos']))
    elif a.cmd == 'indexa': indexa(a.args or LIBRERIAS)
    elif a.cmd == 'parecido':
        for s, r in parecido(a.args[0], a.desde, a.hasta, a.top): print(f'{s:.3f}  {r}')
    elif a.cmd == 'busca':
        for s, r in busca(a.args, a.top): print(f'{s}  {r}')
    elif a.cmd == 'compara':
        r = compara(a.args[0], a.args[1], a.hoja); print(json.dumps(r, ensure_ascii=False, indent=1))
    elif a.cmd == 'receta':
        r = receta(a.args[0], a.carpeta or 'oido', 5, a.sens)
        print(texto_eventos(r['eventos']))
        for e in r['eventos']:
            if e.get('parecidos'): print(f"{e['t']:6.2f}s {e['es']}: " + ' | '.join(Path(p).name for _, p in e['parecidos'][:3]))
    elif a.cmd == 'mezcla': mezcla(a.args[0], a.args[1], a.dur)
    elif a.cmd == 'disena': disena(a.args[0], a.args[1], a.args[2])


if __name__ == '__main__':
    main()
