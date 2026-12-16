"""Música original y efectos de «Mi historia» (15 s, 128 pulsos por minuto, 8 compases). Partitura escrita aquí, nota por nota; instrumentos grabados CC0 del banco BizzCut.
Una sola idea, si–la–sol–re, que empieza tímida en la guitarra, se tuerce en la duda, sube peldaño a peldaño en los intentos y vuelve entera al final.
musica.py → trabajo/audio/{musica,efectos,mezcla,solo_efectos}.wav"""
import os, sys, numpy as np, soundfile as sf
A = os.path.dirname(os.path.abspath(__file__)); K = os.path.abspath(A + '/../../kit/sonidos'); sys.path.insert(0, K + '/scripts')
from banda import Mesa, midi, masterizar, SR, lin, pico_real
from pedalboard import LowpassFilter, Compressor, HighShelfFilter
import pyloudnorm as pyln
DUR = 15.0; N = int(DUR * SR); P = 60 / 128; INI = [f / 30 for f in (0, 56, 112, 169, 225, 281, 338, 394)]

def partitura():
    m = Mesa(128, 4, semilla=7)
    m.pista('guit', -20, pan=-.12, rev=.22, humano=(8, .08), hp_hz=90); m.pista('canto', -18.5, pan=.10, rev=.24, humano=(8, .06), hp_hz=160, grupo='melodia'); m.pista('piano', -21, pan=.15, rev=.20, humano=(7, .08), hp_hz=60)
    m.pista('cello', -24, pan=-.2, rev=.30, humano=(10, .05), hp_hz=80); m.pista('flauta', -22.5, pan=.05, rev=.28, humano=(8, .05), hp_hz=250, grupo='melodia'); m.pista('brillo', -29, pan=-.25, rev=.35, hp_hz=500, grupo='adorno'); m.pista('marimba', -23, pan=.28, rev=.16, hp_hz=150)
    m.pista('bajo', -19, rev=.02, humano=(5, .05), hp_hz=35, mono=True, grupo='bajo', fx=[LowpassFilter(2600)]); m.pista('bateria', -19.5, rev=.07, humano=(4, .07), hp_hz=35, grupo='bateria', fx=[Compressor(threshold_db=-14, ratio=2.5, attack_ms=12, release_ms=90)]); m.pista('percu', -26, pan=.2, rev=.10, humano=(5, .10), hp_hz=180, grupo='bateria')
    # 1 · la foto (0–4): guitarra sola, sol mayor
    m.frase('guit', 'guitarra', 0, 'G2:.5 D3:.5 G3:.5 D3:.5 B2:.5 D3:.5 G3:.5 D3:.5', .55, 1.6); m.frase('canto', 'guitarra', 0, 'B4:1 A4:.5 G4:.5 D5:1.5 B4:.5', .62, 1.15)
    # 2 · el sueño (4–8): do con novena y re; se abre el aire
    m.frase('guit', 'guitarra', 4, 'C3:.5 G3:.5 D4:.5 G3:.5 D3:.5 A3:.5 D4:.5 A3:.5', .62, 1.6); m.frase('canto', 'guitarra', 4, 'E5:1 D5:.5 C5:.5 F#5:1 A5:1', .68, 1.15); m.frase('flauta', 'flauta', 4, '-:1 G5:1 A5:2', .5)
    m.frase('brillo', 'glock', 4, '-:.5 E6:.5 G6:.5 D6:.5 -:.5 F#6:.5 A6:.5 D7:.5', .5); m.acorde('cello', 'cellos', ['C3', 'G3', 'D4'], 4, 2, .5); m.acorde('cello', 'cellos', ['D3', 'A3', 'F#4'], 6, 1.9, .58)
    m.nota('bajo', 'contrabajo', 'C2', 4, 1.8, .65); m.nota('bajo', 'contrabajo', 'D2', 6, 1.6, .65)
    for k in range(8): m.bat('percu', 'shaker' if k % 2 == 0 else 'shaker_sube', 4 + k / 2, .35 + .03 * k)
    # 3 · la duda (8–12): la idea en menor, con un re sostenido que no encaja; si y do se rozan cada vez más rápido
    m.acorde('piano', 'piano', ['E1', 'E2', 'B2'], 8, 3.6, .72); m.frase('canto', 'piano', 8, 'B4:1 A4:.5 G4:.5 D#5:2', .66, 1.3); m.acorde('cello', 'cellos', ['E2', 'B2', 'C4'], 8, 3.7, .62); m.nota('cello', 'cellos', 'D#4', 10, 1.8, .7)
    for x in (8.5, 9, 9.5, 10, 10.33, 10.67, 11, 11.25, 11.5, 11.75): m.nota('marimba', 'marimba', 'B3' if round((x - 8) * 12) % 2 == 0 else 'C4', x, .3, .35 + (x - 8) * .10)
    for k in range(4): m.nota('bajo', 'contrabajo', ('E2', 'E2', 'F2', 'D#2')[k], 8 + k, .8, .7 + .05 * k); m.bat('percu', 'claves', 8.5 + k, .35)
    # 4 · los intentos (12–16): cada copia suya sube un peldaño: la, si, do, re, fa sostenido
    for b, n, ac in ((12, 'A4', 'A3 C4 E4'), (13, 'B4', 'A3 D4 E4'), (14, 'C5', 'A3 D4 F#4'), (14.5, 'D5', 'C4 D4 F#4'), (15, 'F#5', 'C4 E4 F#4')):
        m.acorde('guit', 'guitarra', ac.split(), b, .7, .72, rasgueo=9); m.nota('canto', 'piano', n, b, .8, .8); m.nota('canto', 'piano', midi(n) - 12, b, .8, .6); m.bat('percu', 'chasquido', b, .8)
    m.frase('piano', 'piano', 12, 'A2:.5 E3:.5 A2:.5 E3:.5 D3:.5 A3:.5 D3:.25 A3:.25 D3:.25 A3:.25', .6, .9); m.frase('bajo', 'bajo', 12, 'A1:.75 A1:.25 A1:.5 A1:.5 D2:.5 D2:.5 D2:.5 D2:.45', .8, .8)
    for k in range(8): m.bat('bateria', 'bombo', 12 + k / 2, .42 + .05 * k) if k % 2 == 0 or k > 4 else m.bat('percu', 'conga', 12 + k / 2, .6)
    for k, x in enumerate((14, 14.5, 15, 15.25, 15.5, 15.625, 15.75, 15.875)): m.bat('bateria', 'caja', x, .25 + .075 * k)
    # 5 · el giro (16–20): silencio mientras se rasga el papel, un respiro de cello y entra todo en el pulso 18
    m.acorde('cello', 'cellos', ['D3', 'A3', 'D4'], 16.9, 1.05, .5); m.frase('canto', 'guitarra', 17.5, 'D5:.25 F#5:.25', .7)
    ARM = [(18, 2, 'G1', 'G3 B3 D4 G4'), (20, 2, 'C2', 'G3 C4 E4 G4'), (22, 2, 'D2', 'A3 D4 F#4 A4'), (24, 2, 'E2', 'G3 B3 E4 G4'), (26, 1, 'C2', 'G3 C4 E4 G4'), (27, 1, 'D2', 'A3 D4 F#4 A4')]
    for b, d, r, ac in ARM:
        a = ac.split()
        for x, du, v, up in ((0, .9, .85, True), (.75, .3, .5, False), (1, .45, .68, True), (1.5, .45, .6, False)):
            if x < d: m.acorde('guit', 'guitarra', a, b + x, du, v, rasgueo=8, sube=up)
        m.acorde('piano', 'piano', [midi(a[0]) - 12] + a[1:], b, d * .95, .66); m.acorde('cello', 'cellos', [a[0], a[2]], b, d, .62)
        for x, st, v in ((0, 0, .9), (.75, 0, .6), (1, 12, .7), (1.5, 7, .7)):
            if x < d: m.nota('bajo', 'bajo', midi(r) + st, b + x, .42, v)
    for b in range(18, 28):
        m.bat('bateria', 'bombo', b, .86 if b % 2 == 0 else .55); m.bat('bateria', 'hh', b, .5); m.bat('bateria', 'hh', b + .5, .62); m.bat('percu', 'pandereta', b + .5, .5)
        if b % 2: m.bat('bateria', 'caja', b, .74); m.bat('percu', 'chasquido', b, .8)
        elif b > 18: m.bat('bateria', 'bombo', b - .25, .5)
    m.bat('bateria', 'plato', 18, .62); m.bat('bateria', 'plato', 24, .55)
    for k, x in enumerate((27, 27.25, 27.5, 27.75)): m.bat('bateria', 'caja', x, .4 + .12 * k)
    mel = 'B4:.5 D5:.5 G5:1 | E5:.75 D5:.25 C5:.5 E5:.5 | F#5:.75 E5:.25 D5:.5 A5:.5 | B5:1! A5:.5 G5:.5 | D6:.5! B5:.5 A5:.5 F#5:.5'
    m.frase('flauta', 'flauta', 18, mel, .78); m.frase('canto', 'guitarra', 18, mel, .85, 1.05); m.frase('brillo', 'glock', 18, mel, .5, octava=1)
    for b, ac in ((20, 'C5 E5 G5 E5'), (22, 'D5 F#5 A5 F#5')): [m.nota('marimba', 'marimba', n, b + k / 2, .4, .5) for k, n in enumerate(ac.split())]
    # 6 · la foto (28–32): cae en sol, y la guitarra se queda sola otra vez
    m.acorde('guit', 'guitarra', 'G2 D3 G3 B3 D4 G4'.split(), 28, 3.4, .8, rasgueo=16); m.acorde('piano', 'piano', 'G1 G2 D3 B3'.split(), 28, 3.0, .7); m.acorde('cello', 'cellos', ['G2', 'D3', 'B3'], 28, 2.6, .55); m.nota('bajo', 'bajo', 'G1', 28, 2.2, .85); m.bat('bateria', 'bombo', 28, .85); m.bat('bateria', 'plato', 28, .5)
    m.nota('flauta', 'flauta', 'G5', 28, 1.6, .65); m.frase('canto', 'guitarra', 29, 'B4:.5 A4:.5 G4:.5 D5:1.2', .66, 1.3); m.frase('brillo', 'glock', 30.5, 'B5:.25 D6:.25 G6:.8', .5)
    return m

def efectos():
    o = np.zeros((N + 2 * SR, 2)); r = np.random.default_rng(3); C = {}
    def pon(n, t, g, d=None, pico=True, pan=0., vel=1.):
        """Coloca un sonido del banco: su golpe cae exactamente en t. g: pico en dB. d: se corta a esa duración."""
        if n not in C: y, s = sf.read(f'{K}/{n}.wav', always_2d=True); assert s == SR; C[n] = np.repeat(y, 2, 1) if y.shape[1] == 1 else y
        y = C[n]; e = np.abs(y).max(1); k = int(np.argmax(e > e.max() * (.35 if pico else .06))); k = max(0, k - 200); y = y[k:]
        if d: y = y[:int(d * SR)].copy(); c = min(len(y), int(.03 * SR)); y[-c:] *= np.linspace(1, 0, c)[:, None]
        y = y / (np.abs(y).max() + 1e-9) * lin(g + r.normal(0, .5)) * np.array([1 - max(0, pan), 1 + min(0, pan)]); i = max(0, int(t * SR) - 200); q = y[:len(o) - i]; o[i:i + len(q)] += q
    pa, es, ai = 'papel/', 'escritura/', 'aire/'; traza = lambda n, t, g, d, pan=0.: pon(es + n, t, g, d, False, pan)
    t = INI[0]; traza('marcador_1', t + .02, -13, .5, -.2); pon(pa + 'hoja_5', t + .16, -11); traza('rotulador_2', t + .52, -14, .3, .1); [traza(f'lapiz_{j + 1}', t + .70 + j * .12, -19, .2, (-.5, -.5, .5)[j]) for j in range(3)]; traza('rotulador_3', t + .25, -22, 1.4, .1); traza('marcador_2', t + .98, -13, .38); traza('marcador_grueso_1', t + 1.31, -16, .36, -.4)
    t = INI[1]; pon(pa + 'pagina_1', t, -13, .5); pon(ai + 'whoosh_suave_2', t + .22, -13); pon(ai + 'soplo_5', t + .9, -20); [traza('lapiz_4', t + .16 + j * .11, -22, .1, .4) for j in range(3)]; traza('rotulador_1', t + .36, -18, .9, -.4); traza('marcador_1', t + .43, -15, .6); [traza('lapiz_2', t + .80 + j * .1, -21, .12, .3) for j in range(3)]; [pon(pa + 'hoja_3', t + .35 + j * .2, -20, pan=(-.5, .5, .3)[j]) for j in range(3)]
    t = INI[2]; pon(pa + 'arrugar_2', t + .02, -14, .5); traza('rotulador_3', t + .05, -15, 1.5, -.2); traza('marcador_grueso_3', t + .12, -14, 1.6, .2); pon(pa + 'pagina_4', t + .40, -11); traza('marcador_1', t + .46, -17, .48)
    for j in range(3): traza('marcador_grueso_2', t + (j + 1) * P, -12 + j, .22, (-.5, .5, .4)[j]); pon(pa + 'libro_2', t + (j + 1) * P, -17, pan=(-.4, .4, .3)[j])
    traza('marcador_grueso_4', t + 1.2, -12, .2, -.5)
    t = INI[3]; traza('marcador_2', t + .10, -17, .5); traza('marcador_1', t + .55, -18, .5)
    for j, b in enumerate((0, 1, 2, 2.5, 3)): pon(pa + ('hoja_5', 'libro_3', 'hoja_3', 'libro_2', 'hoja_2')[j], t + b * P + .06, -10, pan=(-.4, .4, 0, -.4, .4)[j]); pon(ai + f'paso_corto_{j + 1}', t + b * P, -19); traza(f'lapiz_{j + 1}', t + b * P + .1, -21, .1); b < 2.9 and [traza('marcador_grueso_4', t + b * P + .2 + z * .1, -15, .1, (-.1, .5, .3, 0)[j]) for z in (0, 1)]
    traza('rotulador_2', t + 1.02, -20, .24, -.4); traza('rotulador_2', t + 1.24, -20, .24, .4)
    t = INI[4]; pon(pa + 'rasgar_4', t + .22, -10, .24, False); pon(pa + 'rasgar_2', t + P - .04, -6, .40, False); pon(pa + 'rasgar_3', t + 2 * P - .10, -5, .7, False); pon(ai + 'whoosh_medio_2', t + 2 * P, -14); pon('tela/bandera_2', t + 2 * P + .18, -21); [pon(pa + f'hoja_{2 + j}', t + 1.15 + j * .13, -23, .12, pan=(-.5, .5, 0)[j]) for j in range(3)]; traza('marcador_1', t + .97, -14, .3); traza('marcador_grueso_1', t + 1.29, -15, .22)
    t = INI[5]; pon(pa + 'hoja_5', t + .12, -13); [traza('rotulador_2', t + x, -20, .3, p) for x, p in ((.0, -.5), (.28, -.2), (.5, .5), (.72, -.3))]; [pon(pa + n, t + x, -14, pan=p) for n, x, p in (('hoja_4', .34, -.5), ('libro_3', .52, .5), ('hoja_3', .50, -.4))]
    [traza(f'lapiz_{j + 1}', t + x, -18, .36, p) for j, (x, p) in enumerate(((.40, -.5), (.60, -.3), (.82, .5), (1.04, -.3)))]; traza('marcador_2', t + .31, -15, .56); [pon('tela/sacudida_1', t + .58 + j * .17, -23 - j, pan=-.5 + j * .05) for j in range(4)]; [pon('tela/sacudida_2', t + 1.0 + j * .18, -24 - j, .12, pan=.5) for j in range(3)]
    t = INI[6]; pon(pa + 'hoja_2', t + .12, -13); tap = ('libro_2', 'libro_3', 'hoja_4', 'libro_2', 'hoja_3')
    for j in range(5): pon(pa + tap[j], t + .08 + j * .055 + .13, -12, .12, pan=(j - 2) * .18); pon(pa + tap[::-1][j], t + P - .04 + j * .06 + .13, -10, .12, pan=(j - 2) * .18)
    [traza(f'lapiz_{j + 1}', t + x, -18, .24, p) for j, (x, p) in enumerate(((.62, -.5), (.76, .5), (.90, -.5), (1.02, .5)))]
    t = INI[7]; pon('camara/obturador_5', t + .01, -5); pon('camara/avance_2', t + .10, -17, .5); pon(ai + 'paso_5', t + .20, -17); pon('objetos/cinta_adhesiva_2', t + .43, -13); traza('marcador_1', t + .50, -13, .52); traza('rotulador_2', t + 1.02, -15, .25); [traza(f'lapiz_{j + 1}', t + .50 + j * .12, -20, .2, (-.5, -.5, .5)[j]) for j in range(3)]; traza('lapiz_4', t + .86, -19, .24, .5); traza('lapiz_5', t + 1.0, -19, .22, -.5); traza('rotulador_1', t + .30, -21, .8)
    [pon('tela/sacudida_1', t + .96 + j * .13, -23 + j, pan=.6 - j * .05) for j in range(4)]; return o

def lufs(y): return pyln.Meter(SR).integrated_loudness(y)
def cola(y, s=.35): y = y[:N].copy(); k = int(s * SR); y[-k:] *= (np.linspace(1, 0, k) ** 1.4)[:, None]; return y
if __name__ == '__main__':
    os.makedirs(A + '/trabajo/audio', exist_ok=True); g = lambda n, y: sf.write(f'{A}/trabajo/audio/{n}.wav', y, SR, subtype='PCM_24')
    print('[1/4 · 25 %] tocando la partitura…', flush=True); m = partitura(); mu = cola(m.mezclar(DUR)); mu *= lin(-16.5 - lufs(mu))
    q = np.arange(N) / SR; h = np.interp(q, [0, 16 * P - .02, 16 * P + .16, 16.85 * P, 16.95 * P, 15], [1, 1, .05, .05, 1, 1]); mu *= h[:, None]   # el silencio antes de rasgar
    print('[2/4 · 50 %] colocando los efectos…', flush=True); ef = cola(efectos(), .1)
    print('[3/4 · 75 %] mezclando…', flush=True); sube = np.interp(q, [0, INI[4] + .5, INI[4] + .9, INI[7] - .05, INI[7], 15], [0, 0, 4.5, 4.5, 0, 0])   # con la banda entera, el papel y el marcador suben para no perderse
    z, red = masterizar(mu + ef * lin(sube)[:, None], lufs=-14.5, techo=-1.6); z = cola(z, .25); s, r2 = masterizar(ef, lufs=-20, techo=-1.6)
    g('musica', mu); g('efectos', ef); g('mezcla', z); g('solo_efectos', s); e = lambda y, a, b: 20 * np.log10(np.sqrt((y[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
    print(f'[4/4 · 100 %] mezcla {lufs(z):.1f} LUFS, {pico_real(z):.2f} dBTP, crestas −{red:.1f} dB · solo efectos {lufs(s):.1f} LUFS, {pico_real(s):.2f} dBTP')
    print('RMS por momento (música | efectos | mezcla):', ' · '.join(f'{k + 1}: {e(mu, a, b):.0f}|{e(ef, a, b):.0f}|{e(z, a, b):.0f}' for k, (a, b) in enumerate(zip(INI, INI[1:] + [15]))))
