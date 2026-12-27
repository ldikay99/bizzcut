"""Hace que la pieza siga tu voz: pone "dur" y "tiempos" en cada escena de pieza.json.
Uso, desde la raíz de BizzCut:
    .venv/bin/python kit/herramientas/transcribir.py mi-voz.mp3 proyectos/mi-video      (deja palabras.json)
    .venv/bin/python proyectos/mi-video/voz_a_tiempos.py proyectos/mi-video/palabras.json
Los textos de pieza.json tienen que ser, en orden, lo que dice la voz. Si algo no coincide, avisa y no toca nada."""
import json, re, sys, unicodedata
from pathlib import Path
AQUI = Path(__file__).resolve().parent
limpia = lambda s: re.sub(r'[^a-z0-9ñ]', '', ''.join(c for c in unicodedata.normalize('NFD', s.lower().replace('ñ', '\1')) if not unicodedata.combining(c)).replace('\1', 'ñ'))
def textos(pieza, e):
    t = list(e.get('textos', []))
    if e['id'] == 'cierre': t = [t[0] if t else 'Comenta', pieza['palabra']] + ([pieza['promesa']] if pieza.get('promesa') else [])
    return t
def reparte(pieza, palabras, cola=2.6):
    W = [(limpia(w['p']), w['d'], w['h']) for w in palabras if limpia(w['p'])]; i = 0; ini = []; T = []
    for e in pieza['escenas']:
        ts = []
        for t in textos(pieza, e):
            k = [limpia(x) for x in t.replace('*', '').split() if limpia(x)]; dicho = [w[0] for w in W[i:i + len(k)]]
            if dicho != k: raise SystemExit(f"En «{e['id']}» la pieza dice «{t}» y la voz «{' '.join(dicho)}». Corrige palabras.json o el texto.")
            ts.append(W[i][1]); i += len(k)
        T.append(ts); ini.append(max(0, ts[0] - .08))
    if i < len(W): raise SystemExit(f'Sobran palabras en la voz desde «{W[i][0]}».')
    ini[0] = 0; fin = W[-1][2] + cola
    for n in range(1, len(ini)): ini[n] = max(ini[n], ini[n - 1] + .62, T[n - 1][-1] + (.3 if n == 1 else .56))  # que alcance a leerse: la escena siguiente espera
    for e, a, b, ts in zip(pieza['escenas'], ini, ini[1:] + [fin], T):
        e['dur'] = round(b - a, 3); tope = e['dur'] - .26; v = [min(max(.04, t - a), tope) for t in ts]
        e['tiempos'] = [round(max(0, x), 3) for x in v]
    return pieza
if __name__ == '__main__':
    f = AQUI / 'pieza.json'; p = reparte(json.loads(f.read_text(encoding='utf8')), json.loads(Path(sys.argv[1]).read_text(encoding='utf8')))
    f.write_text(json.dumps(p, ensure_ascii=False, indent=2) + '\n', encoding='utf8'); print('Listo:', round(sum(e['dur'] for e in p['escenas']), 2), 's. Ahora pasa revisa.')
