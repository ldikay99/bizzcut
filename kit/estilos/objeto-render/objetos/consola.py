"""La consola BizzCut en 3D real. Mismo diseño (760×1000) que kit/estilos/objeto-3d/disp.js."""
import os, subprocess, math
from r3d import *


def _calcos(tmp, op):
    r = []
    for k in ('cara', 'pantalla'):
        f = os.path.join(tmp, f'consola_{k}.png'); subprocess.run([f'{AQUI}/calcos/calco.sh', f'{AQUI}/calcos/consola.html#{k}=1&{op}', f, '760', '1000'], check=True); r.append(f)
    return r


def consola(tmp, cuerpo='#131418', pad='#2a2c33', acento='#FF5200', tinta='#ffffff', gris='#a9abb5', lit=(0, 2), perilla=0, leds=9, tapa='#c9ccd2'):
    q = lambda c: c.replace('#', '%23')
    cara, pant = _calcos(tmp, f'acento={q(acento)}&tinta={q(tinta)}&gris={q(gris)}&cuerpo={q(cuerpo)}&lit={",".join(map(str, lit))}')
    L = (760, 1000); X = lambda x: (x - 380) * .01; Y = lambda y: (500 - y) * .01
    D = .95; O = []
    c = prisma(rect(7.6, 10, .72, 20), D, .13, plastico(cuerpo, rug=.36), seg=8)
    cortes = [prisma(rect(6.52, 4.04, .3, 10, 0, Y(300)), 1, .001, None, z=D - .1, seg=1)]
    for i in range(8):
        cortes.append(prisma(rect(1.56, 1.06, .26, 8, X(66 + i % 4 * 166 + 73), Y(766 + i // 4 * 112 + 48)), 1, .001, None, z=D - .16, seg=1))
    for k in range(14):
        cc = torno([(.075, 0), (.075, 1)], None, seg=24); cc.location = (X(82 + k * 44), Y(528), D - .06); cortes.append(cc)
    O += [restar(c, cortes, .018), *cortes]
    # pantalla con vidrio encima
    O.append(prisma(rect(6.48, 4.0, .28, 10, 0, Y(300)), .05, .005, mat('#050608', rug=.12, capa=1, capa_rug=.02, variacion=.02), z=D - .1, seg=2))
    O.append(calco(pant, (66, 108, 694, 492), L, D - .046, rug=.1, img_luz=.95, alfa=False))
    O[-1].data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1)
    # letras del cuerpo
    O += [calco(cara, (50, 20, 710, 96), L, D + .002), calco(cara, (40, 685, 720, 725), L, D + .002)]
    for k in range(14):
        e = esfera(.062, luz(acento, .95) if k < leds else plastico('#3a3c44'), (X(82 + k * 44), Y(528), D - .03), (1, 1, .6)); O.append(e)
    # perillas: base de goma moleteada y tapa de aluminio
    R = .46
    for i in range(4):
        x, y = X(130 + i * 166), Y(618)
        per = [(R + .05, 0), (R + .05, .05), (R, .09)] + [(R, .09 + .42 * k / 8) for k in range(1, 9)] + arco(R - .06, .51, .06, 0, 90)
        b = torno(per, plastico('#1b1c21', rug=.45), seg=360, estrias=40, prof=.035, zona=(.085, .515)); b.location = (x, y, D)
        t = torno([(R - .075, .56), (R - .075, .585)] + arco(R - .1, .585, .025, 0, 90, 4) + [(.2, .6), (.01, .594)], metal(tapa, rug=.26, aniso=.85)); t.location = (x, y, D)
        a = math.radians([-50, 30, 110, -10][i])
        m = prisma(rect(.065, .2, .03, 6), .02, .008, luz(acento, .95) if i == perilla else plastico('#101114'), z=.6, seg=3); m.location = (x + math.sin(a) * .25, y + math.cos(a) * .25, D); m.rotation_euler.z = -a
        O += [b, t, m]
        if i == perilla: O.append(aro(R + .13, .028, luz(acento, 1.15), (x, y, D + .012)))
    # pads de silicona; los encendidos brillan desde adentro
    for i in range(8):
        on = i in lit; px, py = 66 + i % 4 * 166, 766 + i // 4 * 112
        mm = mat(acento, rug=.38, luz=.3, sss=.15, variacion=.04, capa=.12, capa_rug=.25) if on else goma(pad)
        O.append(prisma(rect(1.46, .96, .2, 10, X(px + 73), Y(py + 48)), .36, .09, mm, z=D - .155, seg=8))
        O.append(calco(cara, (px, py, px + 146, py + 96), L, D + .2075, **(dict(luz=.6, luz_color='#ffffff') if on else {})))
        if on: O.append(prisma(rect(1.54, 1.04, .25, 8, X(px + 73), Y(py + 48)), .02, .004, luz(acento, 1.6), z=D - .158, seg=2))
    return grupo(O)
