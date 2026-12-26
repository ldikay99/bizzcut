"""Pone UN sonido a cada suceso que calcula motor/guion.js: la grabación de lo que se ve y, como mucho, un grave de apoyo.
  python mezcla.py <sucesos.json> <salida.wav> [lista.md]        BANCO = carpeta del banco (la prepara banco.py)
Qué suena con cada cosa está en recetas.json. Al terminar comprueba cantidad, sincronía, nivel y siseo. No sabe si un sonido ENCAJA: eso lo oye una persona.
Método pendiente de aprobación: docs/sonido-por-capas.md."""
import json, math, os, sys
from fractions import Fraction
sys.stdout.reconfigure(encoding="utf-8")
AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = AQUI
while not os.path.exists(os.path.join(RAIZ, "kit", "herramientas", "render.js")) and os.path.dirname(RAIZ) != RAIZ: RAIZ = os.path.dirname(RAIZ)   # también desde una versión guardada
sys.path.insert(0, os.path.join(RAIZ, "kit", "herramientas"))
import sin_wmi, piso
import numpy as np, soundfile as sf, pyloudnorm as pyln
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt
import sonido as H
H.BANCO = os.environ.get("BANCO", H.BANCO); SR = H.SR; D = json.load(open(sys.argv[1], encoding="utf-8")); AJ = D["ajustes"]; R = json.load(open(os.path.join(AQUI, "recetas.json"), encoding="utf-8")); N = int(round(D["dur"]*SR)); lin = lambda d: 10**(d/20); dB = lambda v: 20*math.log10(max(v, 1e-9))
SALAS = {"seco": None, "mesa": (.30, 5200, -19), "sala": (.75, 3600, -17), "noche": (1.3, 2600, -21), "calle": (.55, 3800, -23)}   # cola s, corte agudo Hz, envío dB
VIEJOS = {"rebote", "aire", "lapiz", "camara", "parada", "linea", "entra", "sale", "resplandor", "texto", "crece"}      # sucesos que ya no suenan: un pieza.json viejo puede nombrarlos
SE_PUEDE = {*R["sucesos"], "golpe", "golpe_final", "suelto"}; sala = AJ.get("sala", "mesa"); mal = [q for q in AJ.get("quita", []) if q not in SE_PUEDE | VIEJOS]
if sala not in SALAS: raise SystemExit(f"sonido.sala «{sala}» no existe: {', '.join(SALAS)}")
if mal: raise SystemExit(f"sonido.quita «{mal[0]}» no existe: {', '.join(sorted(SE_PUEDE))}")


def grave(c):
    """El peso: un tono que cae en 40 ms."""
    d = c.get("max", .2); t = np.arange(int(d*SR))/SR; y = np.tanh(1.6*np.sin(2*np.pi*np.cumsum(c["f"]*(1+.9*np.exp(-t/.018)))/SR)*np.exp(-t/(d*.34)))
    n = int(.002*SR); y[:n] *= np.linspace(0, 1, n); y[-6*n:] *= np.linspace(1, 0, 6*n); y = np.repeat(y[:, None], 2, 1).astype("float32"); return y/H.rms50(y).max()*lin(-18)


ultima, turno, _c = {}, {}, {}
def muestra(c, t, f):
    """→ audio a nivel conocido, dónde cae su ancla y su nombre. Objetos iguales = misma familia: solo se turnan sus variaciones."""
    s = c["s"]; st = c.get("st", 0)-max(-2, min(2, 2*math.log2(max(f, .25))))      # más peso, más grave
    if s == "sin/grave": return grave(c), 0, s
    if s.startswith("archivo:"): vs = [(H.cargar(os.path.join(D["base"], s[8:])), 0, s)]
    else:
        if s not in _c: _c[s] = [(H.cargar(p), q.get("ancla", "inicio"), q["archivo"][:-4]) for p, q in H.del_banco(s) if os.path.exists(p)] or sys.exit(f"Falta construir «{s}»: node kit/estilos/cine-producto/cine.mjs instala sonido")
        vs = _c[s]
    turno[s] = turno.get(s, -1)+1; y, anc, nom = vs[turno[s] % len(vs)]; y = y.copy()
    if t-ultima.get(nom, -9) < 1.2: st += (.7, -.8)[turno[s] % 2]
    ultima[nom] = t
    if abs(st) > .05: q = Fraction(2**(-st/12)).limit_denominator(40); y = resample_poly(y, q.numerator, q.denominator, axis=0).astype("float32")
    y = H.filtrar(y, c.get("hp"), c.get("lp")); m = c.get("max")
    if m and len(y) > m*SR: y = y[:int(m*SR)].copy(); n = int(min(.12, m*.4)*SR); y[-n:] *= np.linspace(1, 0, n)[:, None]**2
    r = H.rms50(y); y *= lin(-18)/max(r.max(), np.abs(y).max()/lin(7)); anc = c.get("ancla", anc); a = np.abs(y).max(1)   # nunca más de 7 dB de punta: el limitador no tiene que romper los golpes
    return y, int(np.argmax(r)) if anc == "pico" else 0 if anc in ("cero", 0) else int(np.argmax(a > a.max()*.25)), nom


def panea(y, x):
    a = (max(-.9, min(.9, x))*.8+1)*math.pi/4; m = y.mean(1, keepdims=True); return m*np.array([[math.cos(a), math.sin(a)]])*math.sqrt(2)+(y-m)*.5


manda, resto, env = (np.zeros((N+4*SR, 2)) for _ in range(3)); puestos, sin = [], []
def pon(y, anc, t, bus, mando):
    i = int(round(t*SR))-anc
    if i < 0: y = y[-i:].copy(); y[:96] *= np.linspace(0, 1, len(y[:96]))[:, None]; i = 0
    y = y[:len(bus)-i]; bus[i:i+len(y)] += y
    if mando is not None: env[i:i+len(y)] += y*lin(mando)
MANDAN = {"golpe", "golpe_final"}; sucesos = [e for e in D["sucesos"] if e["que"] not in AJ.get("quita", [])]
for e in sucesos:
    q = e["que"]; f = e.get("f", 1)
    if q == "suelto": partes = [{"s": e["s"], "db": e.get("db", -8), "max": e.get("max")}]
    elif q in MANDAN:
        partes = R["materiales"].get(e.get("material"))
        if not partes: sin.append(f"{q} de «{e.get('material')}»"); partes = R["materiales"]["plastico"]
        if q == "golpe_final": partes = [{**c, "db": c["db"]+1.5, "st": c.get("st", 0)-2} for c in partes]
    else: partes = R["sucesos"].get(q) or sin.append(q) or []
    if len([c for c in partes if c["s"] != "sin/grave"]) > 1 or len(partes) > 2: raise SystemExit(f"recetas.json: «{e.get('material') or q}» tiene más de una grabación y un grave. Deja la que mejor suene a lo que se ve")
    sube = AJ.get("sube", {}).get(q, 0)+(0 if q == "suelto" else 10*math.log10(max(.1, min(1, f))))
    for c in partes:
        y, a, nom = muestra(c, e["t"], f); g = c["db"]+sube; hondo = nom == "sin/grave"; x = e.get("x", 0)*(.3 if hondo else 1)
        pon(panea(y*lin(g), x), a, e["t"], manda if q in MANDAN else resto, None if SALAS[sala] is None or hondo else SALAS[sala][2])
        if not hondo: puestos.append((e["t"], q, e.get("nota") or e.get("material") or "", nom, "con grave" if len(partes) > 1 else "", g, x))


def limita(y, T):
    """Limitador que anticipa 3 ms y mide picos reales (×4), por bloques de 1 ms: el de sonido.py mide la muestra y se le escapan 1–2 dB."""
    b = 48; o = np.abs(resample_poly(y, 4, 1, axis=0)).max(1); o = np.pad(o, (0, -len(o) % (4*b))).reshape(-1, 4*b).max(1); w = np.lib.stride_tricks.sliding_window_view(np.pad(o, 3), 7).max(1); g = np.minimum(1, T/np.maximum(w, 1e-9)); r, a, s = np.empty_like(g), 1., math.exp(-1/60)
    for i, v in enumerate(g): a = min(v, 1-(1-a)*s); r[i] = a
    r = np.convolve(np.pad(r, 2, mode="edge"), np.array([1, 2, 3, 2, 1])/9, "valid"); return y*np.interp(np.arange(len(y)), np.arange(len(r))*b+b/2, r)[:, None]
mix = manda+resto
if SALAS[sala]:
    cola, lp, _ = SALAS[sala]; n = int(cola*1.25*SR); t = np.arange(n)/SR; ir = np.random.default_rng(7).standard_normal((n, 2))*np.exp(-6.9*t/cola)[:, None]; ir = sosfilt(butter(1, [160, lp], "band", fs=SR, output="sos"), ir, axis=0); ir = np.roll(ir, int(.006*SR), 0); ir /= math.sqrt((ir**2).sum()/2)
    mix = mix+fftconvolve(env, ir, axes=0)[:len(mix)]
mix = sosfilt(butter(2, 28, "highpass", fs=SR, output="sos"), mix[:N], axis=0); met = pyln.Meter(SR); meta = AJ.get("lufs", -16); techo = -1.6
if not puestos: raise SystemExit("No hay ningún suceso con sonido")
# con pocos sonidos y silencio de verdad, llegar a un LUFS alto aplastaría los golpes: se sube hasta la meta o hasta recortar 6 dB, lo que llegue antes
G = min(lin(meta-met.integrated_loudness(mix)), lin(techo+6)/np.abs(mix).max()); y = limita(mix*G, lin(techo))
n = int(.04*SR); y[-n:] *= np.linspace(1, 0, n)[:, None]; p = H.pico_real(y); y = y*lin(min(0, -1.0-p)) if p > -1 else y; sf.write(sys.argv[2], y, SR, subtype="PCM_24")

# ---------- comprobaciones: cantidad, sincronía, nivel y siseo ----------
nivel, pico = met.integrated_loudness(y), H.pico_real(y); puestos.sort(key=lambda h: h[0]); av = []; tarde = []; env10 = np.abs(manda[:N]).max(1); ts = [h[0] for h in puestos]
for e in sucesos:
    if e["que"] in MANDAN:      # ¿el golpe suena cuando se ve?
        a, b = max(0, int((e["t"]-.05)*SR)), int((e["t"]+.09)*SR); s = env10[a:b]; d = (np.argmax(s > s.max()*.25)+a)/SR-e["t"] if s.size and s.max() > 0 else 9; tarde.append(abs(d))
        if abs(d) > 1/30: av.append(f"el golpe de {e['t']:.2f} s suena {d*1000:+.0f} ms fuera de la imagen")
junto = max((sum(t <= u < t+1 for u in ts), t) for t in ts)
if junto[0] > 3: av.append(f"{junto[0]} sonidos en un segundo desde {junto[1]:.1f}: el máximo es 3. Quita los de lo que nadie está mirando")
if len(ts)/D["dur"] > 1.4: av.append(f"{len(ts)} sonidos en {D['dur']:.0f} s son demasiados: lo normal es uno por segundo")
if sin: av.append("sin receta propia (suena a plástico o no suena): "+", ".join(sorted(set(sin))))
if not -24 <= nivel <= -13.5: av.append(f"quedó en {nivel:.1f} LUFS: lo normal aquí está entre −24 y −14")
if pico < -4: av.append(f"los golpes solo llegan a {pico:.1f} dBTP: se puede subir")
if pico > -.9: av.append(f"pico de {pico:.1f} dBTP: tiene que quedar en −1 o menos")
agudo, siseo = piso.aviso(y); av += siseo
print(f"  {len(puestos)} sonidos, {junto[0]} como mucho en un segundo · {nivel:.1f} LUFS · pico {pico:.1f} dBTP · entre golpes {agudo:.0f} dB · golpes a {max(tarde, default=0)*1000:.0f} ms o menos de la imagen")
for a in av: print("  ⚠", a)
print("  Falta lo que ningún número dice: que una persona lo oiga y diga si cada sonido encaja con lo que se ve.")
if len(sys.argv) > 3:
    c = lambda v: f"{v:.2f}".replace(".", ","); o = open(sys.argv[3], "w", encoding="utf-8"); o.write(f"# Sonido\n\n{len(puestos)} sonidos · {nivel:.1f} LUFS · pico {pico:.1f} dBTP · sala «{sala}»\n\n| Segundo | Qué pasa | De qué | Sonido | | dB | Lado | ¿Encaja? |\n|---|---|---|---|---|---|---|---|\n")
    for h in puestos: o.write(f"| {c(h[0])} | {h[1]} | {h[2]} | `{h[3]}` | {h[4]} | {h[5]:.0f} | {'centro' if abs(h[6]) < .06 else 'izquierda' if h[6] < 0 else 'derecha'} | |\n")
    o.write("\n"+("\n".join("- ⚠ "+a for a in av) or "Sin avisos.")+"\n\nLa última columna la llena una persona, oyendo el video.\n"); o.close()
