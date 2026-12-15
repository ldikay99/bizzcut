"""Objetos del mundo del video: microfono, camara_cine, claqueta, tijeras, play. Cada uno devuelve un grupo."""
import os, subprocess, math
from r3d import *


def microfono(cuerpo='#131418', acento='#FF5A00', met='#d9dbe0'):
    """Micrófono de estudio con rejilla tejida de verdad, aro de luz y base pesada."""
    O = []; R, H = 1.55, 2.5; z0 = 4.6
    # rejilla: hilos en diagonal sobre una cápsula
    def cap(u, v):  # v 0..1 de abajo a arriba
        L = [R * .12, H, math.pi / 2 * R]; s = v * sum(L)
        if s < L[0] + L[1]: return R * math.cos(u), R * math.sin(u), z0 + s
        a = (s - L[0] - L[1]) / R; return R * math.cos(a) * math.cos(u), R * math.cos(a) * math.sin(u), z0 + L[0] + L[1] + R * math.sin(a)
    V, F = [], []; nu, nv = 84, 62
    for j in range(nv + 1):
        for i in range(nu): V.append(cap(2 * math.pi * (i + (j % 2) * .5) / nu, j / nv * .985))
    for j in range(nv - 1):
        for i in range(nu):
            o = (j % 2); a = j * nu + i; F.append((a, (j + 1) * nu + (i + o) % nu, (j + 2) * nu + i, (j + 1) * nu + (i + o - 1) % nu))
    g = _rej(V, F, metal(met, rug=.2, aniso=0)); O.append(g)
    O.append(esfera(R * .9, mat('#08080a', rug=.95), (0, 0, z0 + H)))
    O.append(torno([(.2, z0 + H + R - .03), (.2, z0 + H + R + .02)] + arco(.14, z0 + H + R + .02, .05, 0, 90, 4), metal(met, rug=.2)))
    e = torno([(R * .9, z0), (R * .9, z0 + H)], mat('#08080a', rug=.95)); O.append(e)
    # banda que abraza la rejilla, cuerpo y aro de luz
    O.append(torno([(R - .02, z0 + 1.18)] + [(R + .1, z0 + 1.22), (R + .13, z0 + 1.3), (R + .13, z0 + 1.62), (R + .1, z0 + 1.7), (R - .02, z0 + 1.74)], cromo(met)))
    cu = [(.5, 1.72)] + arco(.95, 2.27, .55, -90, 0, 12) + [(1.52, 2.8), (1.58, 3.6), (1.63, 4.35)] + arco(1.53, 4.45, .12, 0, 90)
    O.append(torno(cu, brillante(cuerpo)))
    O.append(torno([(R + .02, 4.555), (R + .1, 4.57), (R + .12, 4.62), (R + .1, 4.68), (R, 4.7)], cromo(met)))
    ar = aro(1.575, .05, luz(acento, 1.3), (0, 0, 3.35)); O.append(ar)
    bt = torno([(.3, 0), (.3, .1)] + arco(.22, .1, .08, 0, 90), brillante(acento)); bt.rotation_euler.x = math.radians(88); bt.location = (0, -1.5, 2.72); O.append(bt)
    # horquilla, tubo y base
    ym = metal('#3a3c44', rug=.3, aniso=.2); X = 2.15
    O.append(tubo([(-X, 0, 4.9), (-X, 0, 4.2), (-X, 0, 2.6), (-X * .85, 0, 1.25), (0, 0, 1.05), (X * .85, 0, 1.25), (X, 0, 2.6), (X, 0, 4.2), (X, 0, 4.9)], .15, ym))
    for s in (-1, 1):
        k = torno([(.36, 0), (.4, .05), (.4, .34), (.34, .42), (.01, .42)], brillante(acento), estrias=24, prof=.04, zona=(.04, .35)); k.rotation_euler.y = s * math.pi / 2; k.location = (s * (X + .04), 0, 4.7); O.append(k)
        p = torno([(.1, 0), (.1, .62)], cromo(met), seg=48); p.rotation_euler.y = s * math.pi / 2; p.location = (s * 1.6, 0, 4.7); O.append(p)
    O.append(torno([(.2, .4), (.2, 1.1)], cromo(met)))
    O.append(torno([(2.0, 0), (2.1, .04), (2.12, .12), (2.1, .3), (2.0, .4), (1.8, .45), (.5, .56), (.35, .62), (.3, .8)], brillante(cuerpo)))
    return grupo(O)


def _rej(V, F, m):
    me = bpy.data.meshes.new('rejilla'); me.from_pydata(V, [], F); me.validate(); o = bpy.data.objects.new('rejilla', me); bpy.context.collection.objects.link(o); me.materials.append(m)
    w = o.modifiers.new('w', 'WIREFRAME'); w.thickness = .042; w.use_even_offset = False
    s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 1
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); return o


def camara_cine(cuerpo='#FF5A00', detalle='#131418', met='#d9dbe0', claro='#fff4e2', rojo='#ff2a2a'):
    """Cámara de cine de juguete: dos carretes, lente de vidrio y visor."""
    O = []
    def eje_y(o, x, y, z, s=1): o.rotation_euler.x = math.radians(90 * s); o.location = (x, y, z); O.append(o); return o
    b = prisma(rect(5.6, 3.9, .7, 16), 2.6, .3, brillante(cuerpo)); eje_y(b, 0, 1.3, 3.2)
    fr = prisma(rect(4.9, 1.0, .3, 12), .1, .05, brillante(claro)); eje_y(fr, 0, -1.27, 1.98)
    for k in range(9): eje_y(prisma(rect(.12, .55, .05, 5), .05, .02, plastico(detalle)), .3 + k * .22, -1.34, 1.98)
    # carretes
    for x, r, z in ((-1.35, 1.55, 6.55), (1.6, 1.25, 6.2)):
        cu = [prisma([(p + Vector((math.cos(a) * r * .56, math.sin(a) * r * .56)), n) for p, n in redondo(r * .23)], 3, .001, None, z=-1, seg=1) for a in [math.pi * 2 * i / 5 + .3 for i in range(5)]]
        for y in (-.42, .42):
            d = prisma(redondo(r, 120), .2, .08, brillante(detalle if r > 1.4 else claro)); restar(d, cu, .03); eje_y(d, x, y + .1, z)
        for q in cu: eje_y(q, x, 0, z)
        eje_y(torno([(r * .84, 0), (r * .84, .62)], mat('#2a1c14', rug=.25, capa=.6)), x, .3, z)
        eje_y(torno([(.3, 0), (.3, .1)] + arco(.22, .1, .08, 0, 90), cromo(met)), x, -.52, z)
    # lente hacia el frente-izquierda
    L = [torno([(1.2, 0), (1.25, .06), (1.25, .5), (1.2, .56)], brillante(detalle)),
         torno([(1.08, .5), (1.08, 1.3)], plastico('#1b1c21'), seg=360, estrias=44, prof=.05, zona=(.6, 1.2)),
         torno([(1.1, 1.25), (1.3, 1.5), (1.34, 1.6), (1.34, 2.0), (1.28, 2.08), (1.16, 2.08), (1.1, 1.95), (.98, 1.6), (.9, 1.5)], brillante(detalle)),
         aro(1.24, .035, luz(cuerpo, .9), (0, 0, 2.085)), torno([(1.1, 1.6), (1.1, 1.61)], mat('#050507', rug=.3)),
         torno([(.62, 1.6), (.66, 1.68), (.6, 1.7), (.45, 1.64)], cromo(met))]
    v = esfera(1.08, mat('#1a0f3a', rug=.02, capa=1, capa_rug=.01, variacion=0, metal=.35), (0, 0, 1.62), (1, 1, .33)); L.append(v)
    gl = grupo(L, (-1.05, -1.3, 3.75), (90, 0, 0)); O.append(gl)
    # visor, piloto rojo y trípode corto
    O.append(prisma(rect(1.3, 1.1, .28, 10, 3.2, .1), .9, .16, plastico(detalle), z=3.9))
    eje_y(torno([(.2, 0), (.2, .06)] + arco(.1, .06, .1, 0, 90), luz(rojo, 1)), 2.2, -1.28, 4.45)
    O.append(torno([(.9, .95), (.95, 1.0), (.95, 1.2), (.9, 1.26)], cromo(met)))
    for a in (200, 340, 90):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); O.append(tubo([(c * .4, s * .4, 1.0), (c * 1.1, s * 1.1, .1), (c * 1.8, s * 1.8, -.8)], .17, brillante(detalle), suave=False)); O.append(esfera(.26, goma(cuerpo), (c * 1.8, s * 1.8, -.8)))
    return grupo(O)


def redondo(r, n=64): return [(Vector((math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n))) * r, Vector((math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)))) for i in range(n)]


def claqueta(tmp, cuerpo='#131418', raya='#fff4e2', acento='#FF5A00', met='#d9dbe0', abre=24, **t):
    """Claqueta gruesa de juguete, acostada (grupo sobre XY). abre = ángulo de la tapa."""
    import urllib.parse as U
    f = os.path.join(tmp, 'claqueta.png'); subprocess.run([f'{AQUI}/calcos/calco.sh', f'{AQUI}/calcos/claqueta.html#' + U.urlencode(dict(acento=acento, cuerpo=cuerpo, **t)), f, '900', '620'], check=True)
    O = [prisma(rect(9.2, 6.4, .55, 16), .8, .16, plastico(cuerpo, rug=.34)), calco(f, (0, 0, 900, 620), (900, 620), .803)]
    def barra(y, z=0):
        P = []; base = prisma(rect(9.2, 1.15, .3, 12), .8, .14, brillante(cuerpo)); P.append(base)
        for k in range(5):
            x = -3.55 + k * 1.78; P.append(prisma(redondear([(x - .62, -.4), (x + .18, -.4), (x + .72, .4), (x - .08, .4)], .1, 6), .09, .04, brillante(raya), z=.76, seg=5))
        return P
    g1 = grupo(barra(0), (0, 3.85, 0)); g2 = grupo(barra(0)); g2.location = (4.6, 0, 0)
    piv = grupo([], (-4.05, 4.5, 0), (0, 0, abre)); g2.parent = piv; g2.location = (4.05, .6, 0)
    O.append(prisma(rect(.62, 1.75, .3, 12, -4.05, 4.2), .12, .04, metal(met, rug=.2), z=.84))
    for y in (3.7, 4.5):
        t_ = torno([(.19, 0), (.19, .06)] + arco(.11, .06, .08, 0, 90), brillante(acento)); t_.location = (-4.05, y, .95); O.append(t_)
    return grupo(O + [g1, piv])


def play(cuerpo='#FF5A00', tri='#fff4e2', borde='#131418'):
    """Botón de play gordito: base negra, tapa de vidrio de color y triángulo inflado."""
    s = rect(6.4, 6.4, 1.9, 24)
    O = [prisma(rect(7.2, 7.2, 2.2, 24), 1.1, .42, brillante(borde)), prisma(rect(6.7, 6.7, 2.0, 24), .16, .06, cromo(), z=1.04),
         prisma(s, 1.0, .46, mat(cuerpo, rug=.2, capa=1, capa_rug=.02, sss=.25, sss_esc=.5, variacion=.03), z=1.1),
         derretir(prisma(redondear([(-1.4, -1.95), (2.15, 0), (-1.4, 1.95)], .6, 16), 1.15, .36, brillante(tri), z=1.75), .05, 40)]
    return grupo(O)


def tijeras(mango='#FF5200', met='#dfe1e6', abre=26, tornillo='#131418'):
    """Tijeras grandes: hojas de acero con filo y mangos gruesos de silicona."""
    def media(s):
        hoja = prisma(redondear([(-.42, -1.2), (.42, -1.2), (.5, .6), (.12, 6.2), (-.02, 6.2), (-.42, .9)], [.2, .2, .3, .06, .04, .3], 8), .2, .075, metal(met, rug=.2, aniso=.5))
        pts = [(1.15 + 1.12 * math.cos(a), -4.0 + 1.5 * math.sin(a), .12) for a in [2 * math.pi * k / 16 for k in range(16)]]
        m = goma(mango, rug=.36, capa=.4, capa_rug=.15); ojo = tubo(pts, .42, m, cerrado=True)
        cue = tubo([(0, -.7, .12), (.02, -1.4, .12), (.2, -2.1, .12), (.6, -2.7, .12)], .4, m)
        g = grupo([hoja, ojo, cue]); g.scale = (s, 1, 1); return g
    a, b = media(1), media(-1); a.rotation_euler.z = math.radians(abre / 2); b.rotation_euler.z = math.radians(-abre / 2); b.location.z = .25
    t = torno([(.36, 0), (.36, .08)] + arco(.28, .08, .08, 0, 90), brillante(tornillo)); t.location.z = .43
    r = prisma(rect(.42, .07, .02, 4), .02, .005, cromo(), z=.585, seg=2); r.rotation_euler.z = .7
    return grupo([a, b, t, r])


def audifonos(cuerpo='#131418', acento='#FF5200', met='#d9dbe0', cojin='#26272d'):
    """Audífonos de estudio: diadema acolchada, brazos de acero y cojines blandos."""
    O = []; W, A = 2.75, 3.4
    ar = lambda r, z0, t0, t1, n=24: [(r * math.sin(math.radians(t0 + (t1 - t0) * k / n)), 0, z0 + 1.12 * r * math.cos(math.radians(t0 + (t1 - t0) * k / n))) for k in range(n + 1)]
    d = tubo(ar(W + .12, A, -80, 80), .3, brillante(cuerpo)); d.scale = (1, 1.9, 1); O.append(d)
    f = tubo(ar(W - .2, A + .02, -62, 62), .26, mat(cojin, rug=.6, terciopelo=.25, grano=.25, grano_esc=30)); f.scale = (1, 2.1, 1); O.append(f)
    for s in (-1, 1):
        O.append(tubo([(s * (W + .05), 0, A + .9), (s * (W + .18), 0, A - .1), (s * (W + .28), 0, A - 1.2), (s * (W + .26), 0, A - 2.2)], .13, cromo(met)))
        c = [torno([(1.2, .0), (1.62, .04), (1.7, .14), (1.7, .5), (1.6, .68), (1.35, .78)], brillante(cuerpo)),
             torno([(1.3, .7), (1.3, .84)] + arco(1.22, .84, .08, 0, 90) + [(.3, .93), (.01, .93)], metal(met, rug=.24, aniso=.85)),
             aro(1.36, .05, luz(acento, 1), (0, 0, .8)),
             torno([(.5, .9), (.5, .98)] + arco(.43, .98, .07, 0, 90), brillante(acento)),
             aro(1.2, .48, mat(cojin, rug=.55, terciopelo=.3, grano=.2, grano_esc=30), (0, 0, -.28)), torno([(1.1, -.2), (1.1, -.1)], mat('#0b0b0d', rug=.95))]
        g = grupo(c, (s * (W + .02), 0, A - 2.5), (0, s * 94, 0)); g.scale = (1.12, .96, 1); O.append(g)
    return grupo(O)


def celular(tmp, marco='#d9dbe0', cuerpo='#131418', pantalla=None, **t):
    """Celular con un reel en pantalla (interfaz dibujada en calcos/celular.html, sin personas)."""
    import urllib.parse as U
    f = pantalla
    if not f:
        f = os.path.join(tmp, 'celular.png'); subprocess.run([f'{AQUI}/calcos/calco.sh', f'{AQUI}/calcos/celular.html#' + U.urlencode(t), f, '450', '930', '4'], check=True)
    c = rect(4.9, 9.7, .95, 22)
    O = [prisma(c, .62, .17, metal(marco, rug=.22, aniso=.3)), prisma(rect(4.74, 9.54, .87, 22), .05, .03, mat('#040405', rug=.08, capa=1, capa_rug=.01, variacion=0), z=.6),
         prisma(rect(.07, 1.1, .03, 4), .2, .02, metal(marco), z=.2)]
    O[-1].location = (2.46, 1.6, 0)
    p = calco(f, (0, 0, 450, 930), (450, 930), .653, rug=.08, img_luz=.85); p.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1); O.append(p)
    return grupo(O)


def onda(barras=32, ancho=.36, paso=.54, alto=5.2, color='#fff4e2', silencio='#131418', hueco=(14, 18), semilla=7):
    """Onda de audio en 3D: cápsulas brillantes; los silencios son bolitas del color `silencio`."""
    import random; random.seed(semilla); O = []; mc, ms = brillante(color), brillante(silencio)
    for i in range(barras):
        calla = hueco[0] <= i <= hueco[1]; env = .35 + .65 * abs(math.sin(i / 3.1) * math.cos(i / 11))
        h = ancho * 1.02 if calla else max(ancho * 1.3, alto * env * random.uniform(.5, 1)); x = (i - (barras - 1) / 2) * paso
        if calla: O.append(esfera(ancho * .5, ms, (x, 0, 0)))
        else: O.append(tubo([(x, -h / 2 + ancho / 2, 0), (x, h / 2 - ancho / 2, 0)], ancho / 2, mc, suave=False)); O += [esfera(ancho / 2, mc, (x, q * (h / 2 - ancho / 2), 0)) for q in (-1, 1)]
    return grupo(O)
