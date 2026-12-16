"""Sonido de «Lo bueno está adentro» (corte.py): la misma música original de musica.py hasta el pulso 28 y un cierre nuevo hasta el 38.
Deja trabajo/corte_*.wav y, con «video», arma las dos entregas."""
import os, sys, subprocess, numpy as np, soundfile as sf
A = os.path.dirname(os.path.abspath(__file__)); B = A + '/../../kit/sonidos/'; sys.path.insert(0, B + 'scripts')
from banda import Mesa, masterizar, limitar, redondear
from motor import pico_real, hp
from pedalboard import LowpassFilter, Compressor
SR = 48000; PU = 60 / 128; N = 854400; FP = 30 * PU
def lin(d): return 10 ** (d / 20)
def F(b): return int(round(b * FP)) / FP               # el pulso de la pose que se ve en pantalla

# ── música ────────────────────────────────────────────────────────────────────────────────────────
def musica():
    m = Mesa(128, 4, semilla=5); h = (4.0, .06)
    m.pista('bateria', -21.5, rev=.06, humano=(3, .06), hp_hz=35, grupo='bateria', fx=[Compressor(threshold_db=-14, ratio=3, attack_ms=10, release_ms=90)])
    m.pista('congas', -21.5, pan=.22, rev=.10, humano=(4, .08), hp_hz=90, grupo='bateria'); m.pista('palmas', -23.5, pan=-.05, rev=.14, humano=(5, .1), hp_hz=250, grupo='bateria'); m.pista('percu', -29, pan=-.35, rev=.08, humano=(5, .12), hp_hz=350, grupo='bateria')
    m.pista('bajo', -19, rev=0., humano=(3, .05), hp_hz=35, mono=True, grupo='bajo', fx=[LowpassFilter(3200)]); m.pista('guitarra', -22, pan=-.25, rev=.10, humano=h, hp_hz=130, fx=[Compressor(threshold_db=-18, ratio=2.5, attack_ms=15, release_ms=120)])
    m.pista('marimba', -19, pan=.10, rev=.16, humano=h, hp_hz=180, grupo='melodia'); m.pista('brillo', -27, pan=-.15, rev=.22, humano=h, hp_hz=500, grupo='melodia'); m.pista('flauta', -23.5, pan=.05, rev=.22, humano=(6, .05), hp_hz=220, grupo='melodia'); m.pista('colchon', -27, rev=.2, humano=(6, .05), hp_hz=160)
    AC = {'G': 'G3 B3 D4 G4', 'C': 'G3 C4 E4 G4', 'Em': 'G3 B3 E4 G4', 'Am': 'A3 C4 E4 G4', 'D': 'F#3 A3 D4 F#4', 'D7': 'F#3 C4 D4 A4'}; BA = {'G': ('G1', 'D2'), 'C': ('C2', 'G2'), 'Em': ('E2', 'B1'), 'Am': ('A1', 'E2'), 'D': ('D2', 'A1'), 'D7': ('D2', 'A1')}
    def golpe(b, ac, v=.95, dur=.6):
        m.acorde('guitarra', 'guitarra', AC[ac].split(), b, dur, v, rasgueo=9); m.nota('bajo', 'bajo', BA[ac][0], b, dur, v); m.bat('bateria', 'bombo', b, v); m.bat('congas', 'tumba', b, v)
    def ritmo(b, n, ac, nv):
        """n pulsos de ritmo tropical que vuelven siempre al golpe siguiente: bajo en 3+3, congas, palmas y guitarra a contratiempo."""
        golpe(b, ac, .95, .65); r, q = BA[ac]; x = .75
        while x < n - .01: m.nota('bajo', 'bajo', (q, r)[int(x / .75) % 2 == 0], b + x, .55, .72 if x % 1.5 else .84); x += .75
        for k in range(1, 2 * n):
            x = k / 2
            if k % 2: m.acorde('guitarra', 'guitarra', AC[ac].split()[1:], b + x, .28, .62, rasgueo=6, sube=False)
        for j in range(n):
            if j: m.bat('bateria', 'bombo', b + j, .62)
            m.bat('congas', 'conga_seca', b + j + .25, .34) if nv > 1 else None
            if j % 2: m.bat('congas', 'conga_seca', b + j, .78); m.bat('congas', 'conga', b + j + .5, .72); m.bat('congas', 'conga', b + j + .75, .66); m.bat('palmas', 'chasquido', b + j, .85); m.bat('palmas', 'pandereta', b + j, .55)
            else: m.bat('congas', 'conga_seca', b + j + .5, .50)
            for k in range(4 if nv > 1 else 2): s = 4 if nv > 1 else 2; m.bat('percu', 'shaker' if k % 2 == 0 else 'shaker_sube', b + j + k / s, .58 if k % 2 == 0 else .36)
            if nv > 2: m.bat('percu', 'bongo_agudo', b + j + .5, .5); m.bat('percu', 'bongo_agudo', b + j + .75, .42)
    def canta(b, t, v=.82, brillo=False, fl=False): m.frase('marimba', 'marimba', b, t, v); brillo and m.frase('brillo', 'glock', b, t, .5); fl and m.frase('flauta', 'flauta', b, t, .78, ligado=1.)
    # 0–3  la pregunta: de puntillas
    canta(0, 'G4:.5 B4:.5 D5:.5 B4:.5 E5:.25 D5:.25 B4:.25', .58); m.nota('bajo', 'contrabajo', 'G2', 0, .4, .62); m.nota('bajo', 'contrabajo', 'D2', 1, .4, .6); m.nota('bajo', 'contrabajo', 'G2', 2, .3, .66)
    for x in (1, 2): m.bat('palmas', 'chasquido', x, .75)
    for x in (.5, 1.5, 2.25): m.bat('percu', 'shaker', x, .4)
    # 3–4  ¡tac! y un repique de congas que lleva al ritmo
    golpe(3, 'D7', 1., .3); [m.bat('congas', p, 3 + x, v) for p, x, v in (('conga', .5, .7), ('conga', .625, .6), ('tumba', .75, .85), ('tumba', .875, .7))]; canta(3.5, 'A4:.25 C5:.25', .7)
    # 4–20 cada fruta, un acorde nuevo; cada corte cae en su acento
    ritmo(4, 4, 'G', 1); canta(4, 'D5:.75! B4:.75 D5:.5 E5:.75 D5:.75 G5:.5')
    ritmo(8, 3, 'C', 2); canta(8, 'E5:.75! G5:.75 E5:.75 C5:.5 D5:.25')
    ritmo(11, 3, 'Em', 2); canta(11, 'B4:.75! E5:.75 G5:.75 F#5:.5 E5:.25')
    ritmo(14, 3, 'Am', 3); canta(14, 'A5:.75! G5:.75 E5:.75 C5:.5 E5:.25', brillo=True)
    ritmo(17, 2, 'D7', 3); canta(17, 'F#5:.75! A5:.75 D5:.5 C5:.25 D5:.25', brillo=True); canta(19.25, 'B4:.125 A4:.125 G#4:.125 F#4:.125 D#4:.125 C4:.125', .6); m.nota('bajo', 'bajo', 'D2', 19, .4, .8); m.nota('bajo', 'bajo', 'C#2', 19.5, .3, .7); m.bat('congas', 'conga', 19, .7); m.bat('congas', 'tumba', 19.5, .7)
    # 20–24 silencio · 24–28 el arrecife: vuelve todo
    ritmo(24, 2, 'G', 3); ritmo(26, 1, 'C', 3); ritmo(27, 1, 'D', 3); m.bat('bateria', 'plato', 24, .8); m.acorde('guitarra', 'guitarra', 'G2 D3 G3 B3 D4 G4'.split(), 24, 1.4, 1., rasgueo=14)
    canta(24, 'G5:.75! B5:.75 D6:.5 C6:.5 E6:.5 D6:.5 A5:.5', .92, True, True)
    for n in ('G3', 'B3', 'D4'): m.nota('colchon', 'cellos', n, 24, 2, .7)
    for n in ('G3', 'C4', 'E4'): m.nota('colchon', 'cellos', n, 26, 1, .7)
    for n in ('F#3', 'A3', 'D4'): m.nota('colchon', 'cellos', n, 27, 1, .7)
    # 28–31 la línea de tiempo: sube, corta, corta, y cae el silencio
    golpe(28, 'Em', .9, .3); canta(28, 'E5:.25 F#5:.25 G5:.25 A5:.25', .8, True); [m.bat('percu', 'shaker' if k % 2 == 0 else 'shaker_sube', 28 + k / 4, .5) for k in range(4)]; m.bat('congas', 'conga', 28.5, .7); m.bat('congas', 'conga', 28.75, .75)
    golpe(29, 'C', 1., .35); canta(29, 'G5:.25! E5:.25 G5:.25 B5:.25', .82, True); m.bat('palmas', 'chasquido', 29.5, .8); m.bat('congas', 'tumba', 29.5, .7); m.bat('congas', 'conga', 29.75, .75)
    golpe(30, 'D', 1., .5); canta(30, 'D6:.5! A5:.125 B5:.125 C6:.125 D6:.125', .86, True); [m.bat('congas', p, 30 + x, v) for p, x, v in (('conga', .5, .7), ('conga', .625, .72), ('tumba', .75, .85), ('tumba', .875, .85))]
    # 31–37 la banda entera para el nombre y la llamada a la acción
    ritmo(31, 1, 'G', 3); ritmo(32, 2, 'C', 3); ritmo(34, 2, 'D', 3); ritmo(36, 1, 'G', 3); m.bat('bateria', 'plato', 31, .8); m.bat('bateria', 'plato', 32, .4)
    canta(31, 'G5:.5! B5:.5 E6:.75! D6:.75 C6:.5 B5:.5 A5:.75! F#5:.75 A5:.5 B5:.5 D6:.5', .90, True, True)
    for q, d, ns in ((31, 1, 'G3 B3 D4'), (32, 2, 'G3 C4 E4'), (34, 2, 'F#3 A3 D4'), (36, 1.5, 'G3 B3 D4')): [m.nota('colchon', 'cellos', n, q, d, .7) for n in ns.split()]
    # 37 remate y vuelta de puntillas al principio
    golpe(37, 'G', 1., .4); m.nota('marimba', 'marimba', 'G5', 37, .4, .95); m.nota('marimba', 'marimba', 'B5', 37, .4, .85); m.nota('brillo', 'glock', 'G6', 37, .4, .55); m.bat('palmas', 'chasquido', 37, .95); canta(37.5, 'D4:.125 E4:.125 F#4:.125 A4:.125', .60)
    y = m.mezclar(N / SR, bucle=True)[:N]; g = np.ones(N); t = np.arange(N) / SR / PU; g = np.where((t > 20) & (t < 23.97), np.exp(-np.maximum(0, t - 20) * PU / .045), 1); g *= np.clip((t - 2.55) * -14, 0, 1) * (t < 2.96) + ((t < 2.55) | (t >= 2.96)); return y * g[:, None]

# ── efectos ──────────────────────────────────────────────────────────────────────────────────────
E, USO = np.zeros((N + SR * 3, 2)), []
def fx(n, b, g, d=None, ini=False, fin=False, pan=0., hz=None):
    """Suena n con su ataque en el pulso b. ini: desde el comienzo del archivo. fin: termina justo en b. g en dB sobre su pico."""
    g = g if g > -9 else -9 + (g + 9) * .6          # lo suave se acerca a lo fuerte, para que se oiga en un teléfono
    y, s = sf.read(B + n + '.wav', always_2d=True); assert s == SR; y = np.repeat(y, 2, 1) if y.shape[1] == 1 else y; y = y / (np.abs(y).max() + 1e-9); e = np.abs(y).max(1); k = 0 if ini or fin else max(0, int(np.argmax(e > .35)) - 144); y = y[k:]
    if hz: y = hp(y, hz)
    if d: y = y[:int(d * SR)].copy(); c = min(len(y), int(.03 * SR)); y[-c:] *= np.linspace(1, 0, c)[:, None]
    i = int(b * PU * SR) - (len(y) if fin else 0 if ini else 144); a = max(0, -i); i = max(0, i); y = y[a:][:len(E) - i]; E[i:i + len(y)] += y * lin(g) * (1 - max(0, pan), 1 + min(0, pan)); USO.append(n)
def efectos():
    r = np.random.default_rng(8); pa = ['papel/hoja_4', 'papel/hoja_2', 'papel/libro_2', 'papel/hoja_3', 'papel/libro_3', 'papel/hoja_5']
    def letras(t0, paso, n, g, q=0): [fx(pa[(j + q) % 6], F(t0 + j * paso) + .07, g + r.normal(0, .8) - (3 if 'libro' in pa[(j + q) % 6] else 0), .11, pan=(j - n / 2) * .08) for j in range(n)]
    def corte(b, k, g=0.): fx(f'cocina/tabla_corte_{k}', b, -2 + g); fx(f'cocina/crujido_{k}', b + .02, -8 + g, .34); fx(f'madera/tabla_{k}', b, -7 + g); fx(f'agua/chapuzon_{(k % 3) + 1}', b + .10, -17 + g, .5, hz=300)
    # la pregunta
    letras(.06, .085, 7, -12); letras(.70, .085, 9, -12, 3); fx('aire/whip_1', 1.2, -17); fx('aire/paso_corto_2', 2.6, -13); corte(3, 1, 1.); [fx(f'agua/gota_{j + 1}', 3.3 + .16 * j, -19, pan=(-.4, .4, -.2, .3)[j]) for j in range(4)]
    # globos
    fx('objetos/corcho_1', 4, -8); fx('aire/soplo_2', 4.05, -15, ini=True); fx('aire/whoosh_suave_3', 4.4, -14); [fx(f'aire/paso_corto_{k}', b, -19, pan=p) for k, b, p in ((4, 5.1, -.3), (5, 5.5, .4), (6, 6.1, -.4), (4, 6.5, .2))]
    letras(4.95, .05, 7, -16); letras(5.40, .05, 11, -16, 3); [(letras(b + .25, .05, 3, -14, q), letras(b + .42, .05, n, -13, q + 2)) for q, (b, n) in enumerate(((8, 9), (11, 7), (14, 10), (17, 7)))]      # los textos nuevos
    # sandía: rasga, cae, corte, brotan
    fx('papel/rasgar_4', 7.2, -8, ini=True); fx('aire/whoosh_corto_3', 7.45, -15); fx('golpes/suave_1', F(7.2) + 6 / FP, -8); corte(8, 2); [fx(n, b, g, .2, pan=p) for n, b, g, p in (('papel/hoja_1', 8.2, -13, 0), ('tela/sacudida_2', 8.4, -15, -.4), ('papel/hoja_3', 8.56, -14, .4), ('tela/sacudida_1', 9.0, -17, .3), ('papel/hoja_5', 9.2, -15, -.4))]; fx('aire/soplo_4', 8.75, -17, ini=True)
    # aguacate: tiras que se deslizan, rueda, corte, aletazos
    [fx(f'movimiento/deslizar_{k}', 10.2 + .11 * j, -11 - j * .4, pan=.5 - .2 * j) for j, k in enumerate((2, 1, 3, 4, 1))]; fx('golpes/suave_3', F(10.2) + 6 / FP, -9); corte(11, 3)
    [fx(n, b, g, pan=p) for n, b, g, p in (('tela/sacudida_2', 11.45, -14, -.1), ('tela/sacudida_4', 11.72, -14, .2), ('tela/sacudida_3', 12.02, -13, -.3), ('tela/sacudida_2', 12.30, -13, .4), ('tela/bandera_2', 12.62, -11, -.5), ('tela/sacudida_3', 12.9, -13, .5))]
    # limón: cuadros que saltan, rebota, corte, girasoles
    [fx(f'objetos/burbuja_plastico_{k % 4 + 1}', 13.2 + .065 * k, -15 + .5 * k, pan=-.5 + .14 * k) for k in range(8)]; fx('rebotes/pelota_1', F(13.2) + 4 / FP, -9); fx('rebotes/pelota_2', F(13.2) + 8 / FP, -8); corte(14, 1); [fx(f'agua/burbuja_{j % 6 + 1}', 14 + t, -13 - (j > 4) * 1.5, pan=p) for j, (t, p) in enumerate(((.42, -.4), (.48, .5), (.56, .4), (.62, -.5), (.72, .1), (1.0, 0), (1.14, -.6), (1.24, .6), (1.36, .4), (1.48, -.3), (1.56, -.6), (1.66, .6), (1.78, .2)))]
    # kiwi: onda que crece, salta, corte, mariposas
    fx('movimiento/zoom_entra_2', 16.2, -11, ini=True); fx('aire/whoosh_corto_2', 16.45, -15); fx('golpes/suave_4', F(16.2) + 8 / FP, -9); corte(17, 2); [fx('tela/sacudida_1' if j % 2 else 'papel/hoja_4', 17.45 + .24 * j, -19 + (j % 3), .10, pan=(-.5, .5, -.2, .3)[j % 4]) for j in range(8)]
    # el feo: la hoja lo tapa todo, cae el coco, dos golpes secos, se raja
    fx('papel/pagina_4', 19.45, -8, ini=True); fx('papel/libro_1', 20, -5); fx('golpes/cuerpo_1', 20, -9); t = F(20.35) + 4 / FP; fx('madera/tabla_1', t, -3); fx('caidas/piedra_1', t + .02, -7); fx('caidas/piedra_4', t + .30, -17); letras(20.6, .05, 7, -11, 2); letras(21.0, .045, 13, -11, 4); fx('papel/libro_2', F(21.75) + .14, -9); fx('aire/whip_4', 21.5, -15)
    fx('madera/mazo', 22, -2); fx('caidas/piedra_2', 22, -7); fx('caidas/piedra_3', 22.22, -18, pan=.4); fx('aire/paso_corto_1', 22.72, -13); fx('madera/mazo', 23, 0); fx('madera/ramita_1', 23.01, -4); fx('caidas/piedra_3', 23.02, -6); fx('caidas/piedra_4', 23.25, -16, pan=-.4)
    fx('madera/crujido_1', 23.35, -11, .30); [fx(f'madera/ramita_{k}', b, g) for k, b, g in ((2, 23.45, -9), (3, 23.6, -8), (4, 23.72, -7), (1, 23.82, -6), (2, 23.9, -5))]; fx('movimiento/subida_2', 24, -11, fin=True)
    # el arrecife
    fx('cocina/tabla_corte_3', 24, -3); fx('cocina/crujido_3', 24, -6, .45); fx('papel/rasgar_2', 24, -8, .45); fx('agua/chapuzon_grande', 24.03, -5); fx('agua/chapuzon_2', 25.3, -17); fx('agua/chapuzon_3', 26.6, -18, pan=.3); [fx(f'tela/sacudida_{k}', b, -16, pan=p) for k, b, p in ((2, 25.0, -.6), (3, 25.57, -.3), (4, 26.14, 0), (2, 26.7, .3), (3, 27.28, .6))]
    letras(24.85, .045, 7, -15); letras(25.25, .045, 12, -15, 3)
    # el cierre: tiras, dos cortes, cae el silencio, los clips se juntan, nombre y llamada a la acción
    [fx(f'movimiento/deslizar_{k}', 28 + .10 * j, -10 - j * .4, pan=.5 - .2 * j) for j, k in enumerate((2, 1, 3, 4, 1))]; fx('papel/libro_1', 28.5, -8); fx('aire/paso_corto_1', 28.82, -12)
    for b, k, p in ((29, 1, -.25), (30, 2, .25)): fx(f'cocina/tabla_corte_{k}', b, -1, pan=p); fx(f'papel/rasgar_{k + 1}', b, -8, .16, pan=p); fx(f'madera/tabla_{k}', b, -6, pan=p)
    fx('aire/paso_corto_2', 29.82, -12); fx('aire/whoosh_suave_3', 30.25, -13); fx('papel/libro_3', 30.62, -7); fx('objetos/corcho_2', 30.66, -12); letras(30.55, .06, 7, -10); letras(30.98, .045, 12, -12, 3)
    fx('papel/libro_1', F(31.9) + .14, -4); fx('metal/campanita_1', F(31.9) + .16, -13); fx('papel/libro_2', F(32.4) + .14, -8); fx('papel/rasgar_4', 37.45, -9, ini=True)
    y = E[:N].copy(); y[:len(E) - N] += E[N:]; return y          # la cola vuelve al principio: es un bucle
def mide(y): import pyloudnorm as p; return p.Meter(SR).integrated_loudness(y), pico_real(y)
if __name__ == '__main__':
    print('música…', flush=True); M = musica(); M, _ = masterizar(M, -15.5, -2., bucle=True); print('efectos…', flush=True); S = efectos(); S *= lin(-2.) / 1.; S, _ = redondear(S, -6, -1.5)
    q = np.abs(S).max(1); k = int(.012 * SR); e = np.convolve(q[:N], np.ones(k) / k, 'same'); a = np.exp(-1 / (.11 * SR)); g = np.empty(N); v = 0.   # la música se agacha un poco bajo cada golpe
    for i in range(N): v = e[i] if e[i] > v else v * a + e[i] * (1 - a); g[i] = v
    g = lin(-5.0 * np.clip(g / .30, 0, 1)); X = M * g[:, None] * lin(-1.0) + S * lin(-.5)
    X, r1 = masterizar(X, -14.5, -1.6, bucle=True); Y, r2 = masterizar(S, -14.5 if '--fuerte' in sys.argv else -17.0, -1.6, bucle=True)
    for y in (X, Y): k = int(.003 * SR); y[:k] *= np.linspace(0, 1, k)[:, None]; y[-k:] *= np.linspace(1, 0, k)[:, None]      # la unión del bucle, sin clic
    for n, y, r in (('musica', M, 0), ('efectos', Y, r2), ('mezcla', X, r1)): sf.write(f'{A}/trabajo/corte_{n}.wav', y, SR, 'PCM_24'); l, p = mide(y); print(f'{n:8} {l:6.1f} LUFS  pico real {p:5.1f} dBTP  recorte de crestas {r:.1f} dB  {len(y) / SR:.4f} s')
    print(len(USO), 'efectos,', len(set(USO)), 'distintos')
    if 'video' in sys.argv:
        for w, o in (('mezcla', 'lo_bueno_esta_adentro'), ('efectos', 'lo_bueno_esta_adentro_sin_musica')): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', A + '/trabajo/imagen_corte.mp4', '-i', f'{A}/trabajo/corte_{w}.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-movflags', '+faststart', f'{A}/salida/{o}.mp4'], check=True); print('listo: salida/' + o + '.mp4')
