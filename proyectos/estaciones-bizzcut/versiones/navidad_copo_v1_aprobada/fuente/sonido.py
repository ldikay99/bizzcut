#!/usr/bin/env python3
"""Efectos del video de Copo + Navidad, puestos al fotograma, y mezcla final con la música.

    /home/dikay/Documentos/bizzcut/challenge/kit/sonido/.venv/bin/python sonido.py            efectos + música + medidas (trabajo/*.wav)
    ... sonido.py --video mudo.mp4 salida.mp4                                                  además, une efectos y música al video sin recodificar la imagen

Solo usa el banco propio (kit/sonidos, CC0). El cascabel no existe en el banco: se construye aquí con crótalos, llaves y pandereta.
Los tiempos salen de tiempos.js, los mismos que usa la imagen."""
import json, os, re, subprocess, sys
import numpy as np
import soundfile as sf
AQUI = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(os.path.join(AQUI, "..", "..", "..")); KS = os.path.join(REPO, "kit", "sonidos"); TR = os.path.join(AQUI, "trabajo")
sys.path.insert(0, os.path.join(KS, "scripts"))
from motor import SR, estereo, lin, db, hp, lp, pico_real
from scipy.signal import resample_poly
from fractions import Fraction
Q = json.loads(re.search(r"const Q = (\{.*\})", open(os.path.join(AQUI, "tiempos_nav.js"), encoding="utf-8").read(), re.S).group(1)); C = json.loads(re.search(r"const C = (\{.*\})", open(os.path.join(AQUI, "tiempos.js"), encoding="utf-8").read(), re.S).group(1)); DUR = C["fin"]; N = int(DUR * SR)
_c = {}


def leer(k):
    if k not in _c: y, sr = sf.read(os.path.join(KS, k + ".wav"), dtype="float64", always_2d=True); assert sr == SR; _c[k] = estereo(y)
    return _c[k].copy()


def tono(y, st):
    if not st: return y
    f = Fraction(2 ** (-st / 12)).limit_denominator(160); return resample_poly(y, f.numerator, f.denominator, axis=0)


def rms(y, ms=50.0):
    m = (y ** 2).mean(1); w = max(1, int(ms * SR / 1000)); c = np.concatenate([[0.0], np.cumsum(m)]); i = np.arange(len(m)); a = np.maximum(0, i - w // 2); b = np.minimum(len(m), i + w // 2 + 1); return np.sqrt((c[b] - c[a]) / (b - a) + 1e-20)


def pieza(y, st=0, de=0.0, max=None, entra=0.002, sale=None, hpf=None, lpf=None, ancla="ataque", pan=0.0):
    """Prepara un sonido: tono, recorte, filtros, nivel (RMS de 50 ms a −18 dBFS) y su ancla, medida sobre el resultado."""
    y = tono(y, st)[int(de * SR):]
    if max: y = y[:int(max * SR)]
    if hpf: y = hp(y, hpf)
    if lpf: y = lp(y, lpf)
    n = len(y); e = min(n // 2, int(entra * SR)); s = min(n // 2, int((sale or min(0.05, n / SR / 3)) * SR)); y[:e] *= np.linspace(0, 1, e)[:, None]; y[n - s:] *= np.linspace(1, 0, s)[:, None] ** 1.6
    y *= lin(-18) / rms(y).max(); a = np.abs(y).max(1)
    k = {"ataque": int(np.argmax(a > a.max() * 0.35)), "pico": int(np.argmax(rms(y, 25))), "cero": 0}[ancla]
    if pan: y = y * np.array([min(1, 1 - pan), min(1, 1 + pan)])
    return y, k


_casc = {}


def cascabel(fuerza=1.0, semilla=1, dur=0.34):
    """Sacudida de cascabeles: muchas bolitas de metal que golpean casi a la vez, cada una con su tono y su cola corta."""
    k = (fuerza, semilla, dur)
    if k in _casc: return _casc[k].copy()
    g = np.random.default_rng(semilla); out = np.zeros((int((dur + 0.35) * SR), 2)); cr = leer("metal/crotalos"); ll = [leer(f"objetos/llaves_{i}") for i in (1, 4)]
    for j in range(int(26 * (0.6 + 0.4 * fuerza))):
        t = abs(g.normal(0, dur * 0.16)) if j < 16 else g.uniform(0.02, dur); y = tono(cr, float(g.uniform(1.5, 11)))[:int(0.26 * SR)]; n = len(y); y = hp(y, 2400) * np.exp(-np.arange(n) / (SR * g.uniform(0.03, 0.085)))[:, None]; i = int(t * SR); p = g.uniform(-0.7, 0.7); m = min(n, len(out) - i)
        out[i:i + m] += y[:m] * np.array([1 - p, 1 + p]) * g.uniform(0.35, 1) * (1 if j < 16 else 0.45)
    for s in ll:
        y = hp(s, 5200)[:int(0.22 * SR)]; y *= np.linspace(1, 0, len(y))[:, None] ** 2; out[:len(y)] += y * 0.35 * np.abs(out).max() / (np.abs(y).max() + 1e-9)
    _casc[k] = out / np.abs(out).max() * 0.7; return _casc[k].copy()


CUES = []


def s(t, k, d=0.0, que="", rev=0.0, **o): CUES.append(dict(t=t, k=k, db=d, que=que, rev=rev, **o))


def partitura():
    r = np.random.default_rng(7)
    # ambiente: viento de nieve en los tramos azules (pasadas de aire encadenadas, muy bajas)
    for t in (0.35, 1.0, 2.2, 3.7, 4.4, 11.5, 12.0): s(t, f"aire/whoosh_largo_{[2, 4, 1][int(t * 10) % 3]}", -23, "viento", ancla="pico", st=-3, lpf=2600, pan=0.4 * (-1) ** int(t * 3))
    # 1 · el 24 y la caja
    g = Q["golpe24"]; s(g - 0.04, "aire/whoosh_corto_5", -10, "cae el 24", ancla="pico"); s(g, "golpes/cuerpo_1", 1, "golpe del 24"); s(g, "papel/libro_3", -4); s(g, "golpes/cuerpo_2", -6, max=0.4, sale=0.25); s(g, "tela/sacudida_3", -12, "terciopelo"); s(g + 0.01, "cascabel", -9, "cascabel", rev=0.1, semilla=3)
    for k, t in enumerate(Q["toc"]): s(t, f"madera/toque_{[3, 1, 4][k]}", -5 + 1.5 * k, "golpecito en la caja", pan=[-.25, .25, 0][k]); s(t, f"papel/libro_{2 + k % 2}", -8 + 1.5 * k, st=3, hpf=180); s(t + 0.06, "cascabel", -19 + k, semilla=10 + k, fuerza=.5)
    t = Q["tiembla"] + 0.03; k = 0
    while t < Q["abre"] - 0.05: s(t, ["papel/libro_2", "golpes/suave_2", "madera/toque_3", "golpes/suave_4"][k % 4], -14 + 8 * (t - 1.15) / .35, "tiembla" if k == 0 else "", st=2 + k * .3, max=.12, pan=.5 * (-1) ** k); t += 0.052 - 0.002 * k; k += 1
    s(1.3, "cascabel", -9, "cascabel nervioso", semilla=21, dur=.3); s(Q["abre"] - 0.02, "movimiento/subida_3", -7, "va a abrirse", ancla="pico")
    # 2 · se abre
    a = Q["abre"]; s(a, "papel/libro_3", 2, "salta la tapa", st=-2); s(a, "objetos/corcho_2", -2); s(a, "golpes/cuerpo_3", -1, max=.55, sale=.35); s(a + .01, "papel/rasgar_4", -10, "cartón", ancla="pico", st=-4); s(a + .05, "frio/nieve_paso_1", -3, "estalla la nieve", ancla="pico", st=2); s(a + .04, "tela/bandera_2", -7, ancla="pico"); s(a + .02, "fuego/vapor_2", -13, "polvo de nieve", lpf=7000, max=.8, sale=.5)
    s(a + .22, "aire/whoosh_largo_3", -9, "vuela la tapa", ancla="pico", pan=.5); s(a + .02, "metal/campanita_2", -6, "campanas", rev=.25, st=-2); s(a + .03, "metal/timbre_3", -15, "", rev=.25, st=3); s(a + .06, "cascabel", -6, "", rev=.12, semilla=5, dur=.5)
    for k in range(9): s(a + .28 + k * .085 + r.uniform(0, .03), "frio/nieve_paso_1", -12 - k * .6, "caen bolitas de nieve" if k == 0 else "", de=.38 + .05 * (k % 4), max=.13, st=5 + r.uniform(0, 5), pan=r.uniform(-.7, .7))
    s(Q["asoma"] - .25, "movimiento/zoom_sale_2", -17, "sube la consola", st=-5); s(Q["asoma"], "golpes/suave_3", -9, "se asienta"); s(Q["asoma"] + .02, "cascabel", -13, "", semilla=8, fuerza=.6); s(Q["asoma"] + .1, "frio/hielo_crujido_1", -15, "hielo", rev=.1)
    # nieve que tapa
    v = Q["ventisca"]; s(v - .02, "aire/whoosh_largo_2", -3, "ventisca", ancla="pico"); s(v, "aire/whoosh_largo_4", -6, "", ancla="pico"); s(v + .02, "frio/nieve_paso_1", -10, "", ancla="pico", st=-3)
    # 3 · FRÍO
    a = Q["aterriza"]; s(a, "golpes/cuerpo_1", -2, "cae en la nieve"); s(a + .02, "frio/nieve_paso_1", -1, "", ancla="pico"); s(a, "golpes/suave_1", -8); s(a + .01, "cascabel", -14, "", semilla=13, fuerza=.6); s(Q["fraseA"] + .1, "aire/paso_corto_1", -15, "pincel", ancla="pico")
    for k in range(4): x = Q["frio"] + .14 + k * Q["frioD"] / 4 + .05; s(x, "frio/nieve_paso_1", -5 + k * .5, "se compacta una letra", ancla="pico", de=.2 + .02 * k, max=.42, st=[1, 3, 5, 2][k], pan=-.45 + .3 * k); s(x + .03, f"golpes/suave_{k % 4 + 1}", -14, "", pan=-.45 + .3 * k)
    s(3.98, "frio/hielo_crujido_2", -5, "crecen los carámbanos", ancla="pico", de=.35, max=.6, rev=.12); s(4.22, "frio/escarcha_1", -10, "", ancla="pico", rev=.1)
    for k in range(6): s(3.86 + k * .09 + r.uniform(0, .02), f"vidrio/toque_{k % 4 + 1}", -13, "hielo fino" if k == 0 else "", st=7 + k, pan=-.6 + .24 * k, rev=.3)
    a = Q["gorro"]; s(a - .1, "tela/cortina_2", -13, "baja el gorro", ancla="pico"); s(a, "golpes/suave_2", -2, "cae el gorro"); s(a, "tela/sacudida_2", -10); s(a + .02, "cascabel", -7, "", semilla=15, rev=.1)
    # 4 · CALIENTE
    c = Q["calor"]; s(c + .02, "fuego/llamarada_3", -5, "sube el calor", max=.9, sale=.4); s(c + .22, "aire/whoosh_largo_1", -7, "", ancla="pico"); s(c + .12, "fuego/siseo_1", -17, "la nieve se evapora", max=.6, sale=.4)
    for k in range(8): x = Q["carbon"] + k * Q["carbonP"]; s(x, f"caidas/piedra_{[4, 1, 2, 3][k % 4]}", -5 + .5 * k, f"carbón {k + 1}", st=-5 + (k % 3), pan=-.5 + k / 7); s(x, f"madera/tabla_{k % 4 + 1}", -9 + .5 * k, "", st=-3, pan=-.5 + k / 7)
    s(Q["carbon"] + 7 * Q["carbonP"], "golpes/cuerpo_1", -6, "", st=-2)
    a = Q["fuego"]; s(a - .03, "fuego/fosforo_2", -7, "chispa", pan=-.5); s(a, "fuego/llamarada_1", 1, "llamarada", max=1.1, sale=.5); s(a + .18, "fuego/llamarada_2", -4, "", max=.9, sale=.3, pan=.3); s(a, "golpes/cuerpo_2", -4, "", max=.6, sale=.4); s(a + .05, "fuego/fogata_larga_2", -6, "brasas", ancla="cero", max=1.0, entra=.1, sale=.25, hpf=200)
    for k in range(11): s(a + .12 + k * .07 + r.uniform(0, .04), f"madera/ramita_{k % 4 + 1}", -8 + r.uniform(-3, 3), "chispas" if k == 0 else "", pan=r.uniform(-.7, .7), st=r.uniform(-4, 2))
    s(6.96, "aire/whoosh_medio_2", -3, "zambullida", ancla="pico"); s(7.0, "golpes/cuerpo_4", -5, "corte")
    # 5 · se enciende
    d = Q["derrite"]; s(d, "fuego/siseo_3", -14, "vapor", max=.85, sale=.5, lpf=9000); s(d + .05, "fuego/vapor_3", -15, "", max=.9, sale=.5, lpf=8000); s(d, "frio/hielo_derretir_1", -10, "se derrite", ancla="cero", max=1.1, sale=.4); s(d + .18, "frio/nieve_paso_1", -14, "resbala la nieve", ancla="pico", st=-5)
    for k, x in enumerate((7.2, 7.33, 7.42, 7.6, 7.69, 7.86, 8.12, 8.33)): s(x, [f"agua/gota_{k % 5 + 1}", f"agua/gota_metal_{k % 4 + 1}"][k % 2], -6 - (k > 4) * 2, "gotas" if k == 0 else "", pan=[-.6, .3, .7, -.2][k % 4], rev=.12)
    for k in range(20): x = Q["bombi"] + k / 20 * Q["bombiD"] + .004; s(x, f"interfaz/interruptor_{k % 2 + 1}", -7 + .15 * k, "prenden los bombillos" if k == 0 else "", pan=.7 * np.sin(k * .8), st=k * .25); s(x, f"vidrio/toque_{k % 4 + 1}", -19, "", st=5 + k * .4, pan=.7 * np.sin(k * .8), max=.1, rev=.2)
    s(Q["pant"], "interfaz/interruptor_6", -2, "prende la pantalla"); s(Q["pant"] + .02, "movimiento/zoom_entra_1", -14, "", ancla="cero", lpf=6000)
    for k in range(10): s(Q["leds"] + k * .03, f"tiempo/tic_{k % 5 + 1}", -12, "luces de nivel" if k == 0 else "", pan=-.5 + k * .06)
    s(Q["perilla"], "interfaz/interruptor_3", -8, "perilla", pan=-.4)
    for x, p in ((Q["pad0"], -.4), (Q["pad2"], .2)): s(x, "interfaz/interruptor_6", -4, "botón", pan=p, st=2); s(x, "teclado/enter_4", -5, "", pan=p)
    for x, k in ((Q["corte1"], 1), (Q["corte2"], 3)): s(x + .03, f"objetos/tijeras_{k}", -5, "corta el silencio", ancla="pico", max=.5, sale=.2); s(x + .14, "interfaz/pop_2", -8, "se une")
    # 6 · la carta
    s(Q["latigo"] + .14, "aire/whoosh_medio_1", -1, "latigazo", ancla="pico"); s(Q["latigo"] + .12, "aire/whoosh_corto_4", -4, "", ancla="pico"); s(9.06, "cascabel", -8, "guirnalda", semilla=31, dur=.4, rev=.1); s(9.07, "vidrio/botella_2", -11, "bolas", pan=-.5, st=4, rev=.2); s(9.11, "vidrio/botella_3", -12, "", pan=.4, st=6, rev=.2)
    s(8.95, "fuego/fogata_larga_1", -19, "chimenea de fondo", ancla="cero", max=2.0, entra=.15, sale=.35, hpf=250)
    a = Q["nota"]; s(a - .03, "papel/hoja_5", -5, "cae el papel", ancla="pico"); s(a, "golpes/suave_4", -5); s(a + .01, "papel/pagina_4", -8, "", ancla="pico")
    for k in range(3): x = Q["letra"] + k * Q["letraP"]; s(x, f"escritura/marcador_grueso_{[4, 1, 4][k]}", -6, f"escribe el renglón {k + 1}", ancla="cero", de=[0, .05, .3][k], max=.215, entra=.006, sale=.03, st=[0, 1, 2][k], pan=-.15)
    s(Q["raya"], "escritura/marcador_2", -4, "subraya", ancla="cero", de=.03, max=.16, sale=.04)
    for k, x in enumerate(Q["salidas"]): s(x, f"interfaz/pop_{[1, 5, 4][k]}", -5, ["sin pausas", "con subtítulos", "¡listo!"][k], pan=[-.4, 0, .4][k]); s(x, "metal/timbre_3", -5 + k * .5, "campanita", st=[-5, -1, 2][k], pan=[-.4, 0, .4][k], rev=.2, max=.9, sale=.6)
    # 7 · el comentario
    h = Q["helada"]; s(h + .06, "frio/hielo_crujido_4", -4, "se congela la pantalla", ancla="ataque", rev=.1); s(Q["heladaC"] - .03, "frio/hielo_crujido_3", -3, "", ancla="pico", de=.1, max=.75, rev=.1); s(h + .12, "frio/escarcha_2", -9, "", ancla="cero", max=.5)
    a = Q["barra"]; s(a, "golpes/cuerpo_1", -2, "cae la barra de hielo", st=-1); s(a, "frio/hielo_vaso_6", -3, "", rev=.1); s(a + .01, "vidrio/vaso_mesa_3", -7); s(a + .03, "frio/nieve_paso_1", -11, "", ancla="pico", st=3)
    for k, x in enumerate(Q["teclas"]): s(x, f"teclado/tecla_{[2, 7, 4, 6][k]}", -1, "FRÍO"[k], pan=-.25 + .12 * k); s(x, f"vidrio/toque_{k + 1}", -16, "", st=6, rev=.15)
    s(11.82, "aire/paso_corto_2", -19, "cursor", ancla="pico", pan=.4)
    a = Q["clic"]; s(a, "raton/clic_3", 1, "clic en Publicar", pan=.2); s(a, "raton/clic_4", -2, "", pan=.2); s(a + .04, "fuego/fosforo_2", -10, "prende el botón", pan=.4); s(a + .06, "fuego/llamarada_2", -6, "", max=.5, sale=.2, pan=.35); s(a + .05, "frio/hielo_crujido_4", -3, "se agrieta", rev=.08)
    for k in range(9): x = a + .05 + .4 * (k / 8) ** .8; s(x, f"madera/ramita_{k % 4 + 1}", -11 + .5 * k, "", pan=.6 - k * .14, st=-2); s(x + .01, f"vidrio/botella_{k % 4 + 1}", -17 + .5 * k, "", st=3 + k % 3, pan=.6 - k * .14, max=.09)
    a = Q["quiebra"]; s(a, "caidas/plato_roto", 0, "revienta el hielo", rev=.1); s(a, "golpes/cuerpo_3", 1, "", max=.6, sale=.4); s(a, "frio/hielo_vaso_5", -3, ""); s(a + .04, "frio/hielo_vaso_3", -5, "", pan=-.5); s(a + .1, "frio/hielo_vaso_1", -8, "", pan=.5, st=3); s(a, "vidrio/brindis_2", -8, "", rev=.2); s(a + .01, "fuego/llamarada_1", -3, "el fuego abre el cierre", max=.7, sale=.4)
    for k in range(8): s(a + .16 + k * .045, f"vidrio/toque_{k % 4 + 1}", -9 - k * .7, "pedacitos" if k == 0 else "", st=r.uniform(4, 12), pan=r.uniform(-.8, .8), rev=.25)
    # 8 · el cierre
    s(Q["comenta"] + .08, "aire/paso_corto_3", -9, "Comenta", ancla="pico"); a = Q["frio2"]; s(a, "golpes/cuerpo_1", 0, "cae FRÍO"); s(a, "papel/libro_3", -5); s(a + .02, "frio/nieve_paso_1", -3, "", ancla="pico", st=2, max=.7); s(Q["link"] + .13, "aire/paso_corto_6", -9, "y te envío el link", ancla="pico")
    a = Q["gorro2"]; s(a, "golpes/suave_2", -4, "gorro"); s(a, "cascabel", -3, "remate de cascabeles", semilla=41, dur=.55, rev=.15); s(a, "metal/campanita_2", -5, "campana", rev=.3, st=-2); s(a + .02, "metal/timbre_3", -13, "", st=-5, rev=.3); s(Q["sale2"] + .1, "papel/hoja_3", -10, "asoma la consola", ancla="pico")
    for x, d2 in ((13.5, -12), (14.0, -13)): s(x, "cascabel", d2, "cascabel suave", semilla=int(x * 10), fuerza=.5, dur=.25)
    s(13.25, "fuego/fogata_1", -25, "calor de fondo", ancla="cero", max=1.4, entra=.4, sale=.5)
    s(Q["hunde"] + .1, "movimiento/bajada_2", -11, "se guarda", max=.45, sale=.2); s(Q["hunde"] + .33, "golpes/suave_3", -8, "toca el fondo"); s(Q["tapa2"] - .15, "aire/whoosh_medio_3", -8, "vuelve la tapa", ancla="pico", pan=.45)
    a = Q["tapa2"]; s(a, "papel/libro_3", 1, "cierra la tapa", st=-1); s(a, "golpes/cuerpo_1", -2); s(a, "madera/toque_3", -5); s(a + .02, "cascabel", -7, "", semilla=45, rev=.05)
    s(Q["bucle"] + .12, "aire/whoosh_corto_2", -6, "la nieve vuelve al principio", ancla="pico"); s(Q["bucle"] + .13, "aire/whoosh_medio_5", -8, "", ancla="pico"); s(Q["bucle"] + .12, "frio/nieve_paso_1", -11, "", ancla="pico")


def copo():
    """Los 16 segundos de Copo. Aquí los tiempos son los del video completo."""
    r = np.random.default_rng(11)
    for t in (2.9, 3.9): s(t, "aire/whoosh_largo_4", -20, "viento de noche", ancla="pico", st=-5, lpf=1800, pan=.3 * (-1) ** int(t))
    # 1 · grabar es fácil
    a = C["facil"]; s(a - .05, "aire/whoosh_corto_5", -11, "cae FÁCIL", ancla="pico"); s(a, "golpes/cuerpo_1", -1, "golpe"); s(a + .02, "frio/nieve_paso_1", -2, "nieve", ancla="pico", max=.5); s(a, "golpes/suave_1", -8); s(.06, "interfaz/interruptor_6", -9, "graba", pan=.4)
    for k, x in enumerate((C["eeeh"], C["este"])): s(x, f"interfaz/burbuja_{k + 1}", -6, ["eeeh…", "este…"][k], pan=.25); s(x + .67, "interfaz/pop_suave_2", -12, "", pan=.25)
    # 2 · editar es eterno
    n = C["noche"]; s(n + .08, "movimiento/bajada_2", -11, "cae la noche", max=.6, sale=.3); s(n + .25, "aire/whoosh_medio_3", -8, "se caen las letras", ancla="pico"); s(C["frase2"] + .1, "aire/paso_corto_1", -15, "pincel", ancla="pico")
    for k in range(6): x = C["eterno"] + k * C["eternoP"]; s(x, f"frio/hielo_vaso_{[6, 1, 3, 2, 5, 4][k]}", -7, "letras de hielo" if k == 0 else "", max=.28, sale=.12, pan=-.5 + .2 * k, rev=.12); s(x, f"golpes/suave_{k % 4 + 1}", -10, "", pan=-.5 + .2 * k)
    for k, x in enumerate(C["nieve"]): s(x, "frio/nieve_paso_1", -3 + k * .5, "le cae nieve encima" if k == 0 else "", ancla="pico", st=-4 + k, max=.5, pan=-.3); s(x, f"golpes/cuerpo_{[2, 4, 2, 4][k]}", -10 + k, "", max=.35, sale=.2, pan=-.3)
    for k in range(13): s(2.62 + k * .15, f"tiempo/tic_{k % 5 + 1}", -13 + .25 * k, "el reloj corre" if k == 0 else "", pan=.4)
    a = C["asoma"]; t = a
    for k in range(7): s(a + k * .055, ["golpes/suave_2", "frio/nieve_paso_1"][k % 2], -15 + 1.3 * k, "tiembla la nieve" if k == 0 else "", max=.12, ancla="pico", pan=.4 * (-1) ** k)
    s(C["revienta"] - .03, "movimiento/subida_3", -8, "va a salir", ancla="pico")
    # 3 · solo pídelo
    a = C["revienta"]; s(a, "golpes/cuerpo_3", 1, "¡sale Copo!", max=.6, sale=.35); s(a + .03, "frio/nieve_paso_1", 0, "revienta la nieve", ancla="pico", st=2); s(a + .03, "tela/bandera_2", -8, "", ancla="pico"); s(a + .12, "aire/whoosh_largo_3", -8, "", ancla="pico"); s(a + .05, "cascabel", -7, "cascabel", rev=.1, semilla=61, dur=.45); s(a + .02, "metal/campanita_2", -9, "", rev=.25)
    for k in range(7): s(a + .3 + k * .09, "frio/nieve_paso_1", -14 - k * .6, "", de=.38 + .05 * (k % 4), max=.13, st=5 + r.uniform(0, 5), pan=r.uniform(-.7, .7))
    s(a + .2, "papel/hoja_5", -7, "levanta el cartel", ancla="pico")
    for k, x in enumerate(C["lin"]): s(x, f"escritura/marcador_grueso_{[4, 1, 4][k]}", -6, f"escribe el renglón {k + 1}", ancla="cero", de=[0, .05, .3][k], max=C["linD"][k] - .03, entra=.006, sale=.03, st=k, pan=-.1)
    s(C["raya"], "escritura/marcador_2", -4, "subraya", ancla="cero", de=.03, max=.16, sale=.04)
    # 4 · adiós, silencios
    a = C["cinta"]; s(a + .05, "aire/whoosh_medio_1", -2, "pasa la película", ancla="pico"); s(a + .05, "aire/whoosh_corto_4", -6, "", ancla="pico")
    for k in range(9): s(a - .12 + k * .042, f"objetos/trinquete_{k % 5 + 1}", -14, "", max=.06, pan=.8 - k * .2)
    s(C["frase4"] + .1, "aire/paso_corto_3", -14, "pincel", ancla="pico")
    for k, x in enumerate(C["corte"]): s(x, f"objetos/tijeras_{[1, 3][k]}", 0, ["corta el eeeh", "corta el este"][k], ancla="pico", max=.5, sale=.2, pan=[-.25, .25][k]); s(x + .02, "papel/rasgar_4", -13, "", ancla="pico", max=.3); s(x + .12, "aire/whoosh_corto_2", -10, "salta", ancla="pico", pan=[-.4, .4][k])
    for k, x in enumerate(C["une"]): s(x, "metal/barra_1" if k == 2 else f"golpes/suave_{k + 1}", [-7, -7, -12][k], "se une", max=.4, pan=-.4 + .4 * k); s(x, f"interfaz/pop_{[1, 5, 4][k]}", -5, "", pan=-.4 + .4 * k, st=2 * k)
    for k in range(6): s(C["cuenta"] + k * (C["treinta"] - C["cuenta"]) / 6, f"tiempo/tic_{k % 5 + 1}", -8, "baja el reloj" if k == 0 else "", pan=.3, st=k)
    a = C["treinta"]; s(a, "golpes/cuerpo_1", -2, "0:30"); s(a, "metal/timbre_3", -4, "campana", rev=.25, max=1.0, sale=.6); s(a + .02, "dinero/moneda_2", -12, "brillo", rev=.2, pan=.2)
    s(C["cel"] - .03, "movimiento/zoom_entra_2", -7, "se mete en el cuadro", ancla="pico"); s(C["cel"] + .08, "aire/whoosh_medio_2", -5, "sale del celular", ancla="pico")
    # 5 · ¡listo!
    for x in (C["sub1"], C["sub1"] + .25, C["sub2"], C["sub2"] + .2): s(x, "interfaz/pop_suave_1", -9, "subtítulo", pan=.2)
    a = C["listo"]; s(a - .05, "aire/whoosh_corto_5", -11, "", ancla="pico"); s(a, "golpes/cuerpo_1", 1, "¡LISTO!"); s(a, "tela/sacudida_3", -11, "terciopelo"); s(a + .01, "metal/campanita_2", -7, "campana", rev=.25, st=2); s(a + .03, "cascabel", -9, "", semilla=63, dur=.4, rev=.1)
    s(C["antes"], "golpes/suave_3", -7, "entra el de antes", pan=-.5); s(C["antes"] - .06, "aire/paso_corto_2", -13, "", ancla="pico", pan=-.5)
    # 6 · el regalo
    a = C["telon"]; s(a + .16, "aire/whoosh_largo_2", -3, "cae el regalo gigante", ancla="pico"); s(a + .14, "papel/arrugar_1", -11, "papel de regalo", ancla="pico", max=.5, sale=.25)
    a = C["caja"]; s(a - .08, "aire/whoosh_corto_2", -9, "baja la caja", ancla="pico", st=-3); s(a, "golpes/cuerpo_1", 2, "cae la caja", st=-2); s(a, "papel/libro_3", -3, "cartón", st=-2); s(a + .02, "frio/nieve_paso_1", -1, "nieve", ancla="pico"); s(a + .02, "cascabel", -7, "", semilla=65, dur=.4, rev=.1)
    a = C["etiqueta"]; s(a + .05, "objetos/corcho_2", -8, "salta la etiqueta", pan=.1); s(a + .22, "papel/hoja_3", -7, "", ancla="pico"); s(a + .3, "metal/timbre_3", -9, "BizzCut", rev=.25, max=1.0, sale=.6, st=2)
    for k, x in enumerate(C["salta"]): s(x + .1, "frio/nieve_paso_1", -11, "Copo salta" if k == 0 else "", ancla="pico", st=2, max=.3, pan=-.4); s(x + .1, "cascabel", -15, "", semilla=70 + k, fuerza=.5, dur=.2)
    a = C["vuela"]; s(a + .22, "aire/whoosh_medio_5", -7, "vuela la etiqueta", ancla="pico")
    for k in range(3): s(a + .2 + k * .2, "frio/nieve_paso_1", -13, "", ancla="pico", max=.25, st=3, pan=-.5 - .15 * k)


def redondea(y, tope):
    """Redondea solo la punta de un golpe que pasa de «tope» dBFS, a 4× para que no queden picos entre muestras."""
    x = resample_poly(y, 4, 1, axis=0); T = lin(tope); k = T * .7; a = np.abs(x)
    if a.max() <= T: return y
    m = a > k; x[m] = np.sign(x[m]) * (k + (T - k) * np.tanh((a[m] - k) / (T - k))); return resample_poly(x, 1, 4, axis=0)[:len(y)]


def efectos():
    from pedalboard import Pedalboard, Reverb, HighpassFilter
    CUES.clear(); partitura(); [c.update(t=c["t"] + C["off"]) for c in CUES]; copo(); CUES.sort(key=lambda c: c["t"]); bus = np.zeros((N + 3 * SR, 2)); env = np.zeros_like(bus); filas = []
    for c in CUES:
        o = {k: v for k, v in c.items() if k in ("st", "de", "max", "entra", "sale", "hpf", "lpf", "ancla", "pan")}
        y, a = pieza(cascabel(c.get("fuerza", 1.0), c.get("semilla", 1), c.get("dur", .34)) if c["k"] == "cascabel" else leer(c["k"]), **o); y = redondea(y * lin(c["db"]), -11.0 if "ramita" in c["k"] else -5.0);  # las chispas, muy cortas, harían saltar el pico al comprimir
        i = int(round(c["t"] * SR)) - a; y0 = max(0, -i); i = max(0, i); y = y[y0:]; m = min(len(y), len(bus) - i); bus[i:i + m] += y[:m]
        if c["rev"]: env[i:i + m] += y[:m] * c["rev"] * 2
        filas.append(c)
    bus += Pedalboard([HighpassFilter(400), Reverb(room_size=.45, damping=.45, wet_level=1, dry_level=0, width=1)])(env.T.astype(np.float32), SR).T.astype(np.float64)
    bus = hp(bus, 32)[:N]; f = int(.012 * SR); bus[-f:] *= np.linspace(1, 0, f)[:, None]; return bus, filas


def main():
    import pyloudnorm as pyln
    from banda import limitar as _lim
    from scipy.ndimage import maximum_filter1d, minimum_filter1d, uniform_filter1d
    os.makedirs(TR, exist_ok=True); M = pyln.Meter(SR); L = M.integrated_loudness
    def limita(y, techo): o, _ = _lim(resample_poly(y, 4, 1, axis=0), techo, mira_ms=12.0, suelta_ms=420.0); return resample_poly(o, 1, 4, axis=0)[:len(y)]
    for k in range(6): sf.write(os.path.join(TR, f"cascabel_{k + 1}.wav"), cascabel(.8, 100 + k, .16), SR, subtype="PCM_24")
    fx, filas = efectos()
    import musica; mus = musica.grabar(DUR)[:N]; techo = -1.9; solo = fx * lin(-16.2 - L(fx))
    for _ in range(4): o = limita(solo, techo); solo *= lin(-16.2 - L(o))
    solo_l = limita(solo, techo); efx = rms(solo_l, 50.0); lf = db(maximum_filter1d(efx, int(.07 * SR)) + 1e-9)
    # la música se agacha lo justo debajo de cada efecto fuerte; los efectos mandan
    def baja(g, obj=5.0, tope=9.0):
        m = mus * lin(g); lm = db(rms(m, 200.0) + 1e-9); q = -np.clip(obj - (lf - lm), 0, tope) * np.clip((lf + 34) / 8, 0, 1); q = uniform_filter1d(minimum_filter1d(q, int(.05 * SR)), int(.11 * SR)); return m * lin(q)[:, None], q
    gm = -21.5 - L(mus) + musica.NIVEL; mm, q = baja(gm); mix = solo_l + mm; G = 0.0
    for _ in range(6): o = limita(mix * lin(G), techo); G += -14.5 - L(o)
    full = limita(mix * lin(G), techo)
    for nm, y in (("efectos", solo_l), ("musica", mus), ("musica_en_mezcla", mm * lin(G)), ("efectos_en_mezcla", solo_l * lin(G)), ("completo", full)): sf.write(os.path.join(TR, nm + ".wav"), y, SR, subtype="PCM_24")
    print(f"{len(filas)} sonidos · efectos {L(solo_l):.1f} LUFS, pico {pico_real(solo_l):.1f} · música sola en la mezcla {L(mm * lin(G)):.1f} LUFS · completo {L(full):.1f} LUFS, pico {pico_real(full):.1f} dBTP · el limitador quita {max(0, db(np.abs(mix * lin(G)).max()) - techo):.1f} dB · la música se agacha hasta {-q.min():.1f} dB (mediana {-np.median(q):.1f})")
    json.dump([{k: v for k, v in c.items()} for c in filas], open(os.path.join(TR, "cues.json"), "w"), ensure_ascii=False, indent=0, default=float)
    if "--video" in sys.argv:
        i = sys.argv.index("--video"); mudo, a = sys.argv[i + 1:i + 3]
        for y, sal in ((full, a),):
            # sin PNS: ese atajo del códec cambia la nieve y el hielo por ruido y hace saltar el pico
            assert not os.path.exists(sal), sal + " ya existe"
            w = os.path.join(TR, "_mux.wav"); sf.write(w, y, SR, subtype="PCM_24")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mudo, "-i", w, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-aac_coder", "twoloop", "-aac_pns", "0", "-aac_tns", "0", "-aac_is", "0", "-b:a", "320k", "-ar", "48000", "-t", str(DUR), "-movflags", "+faststart", sal], check=True)


if __name__ == "__main__": main()
