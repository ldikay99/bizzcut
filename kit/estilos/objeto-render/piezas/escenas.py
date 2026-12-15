"""Las fotos 3D de cada pieza 9:16. Uso: .venv/bin/python piezas/escenas.py nombre salida.png [escala muestras]"""
import sys, os, time, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from r3d import *
from objetos.consola import consola
from objetos.estudio_grabacion import *
tmp = tempfile.mkdtemp()


def minutos():
    fondo('#FFCC00'); estudio('#FFCC00', mira=(0, 0, 1))
    g = consola(tmp); g.rotation_euler = [math.radians(a) for a in (15, -8, 25)]; asentar(g, 1.2)
    camara((0, 0, 1.6), dist=53, elev=50, lente=80, f=1.1, dy=.142, foco=(0, 0, 2))
    en_cuadro(microfono(acento='#FF5200'), .88, .455, 47, (-66, 14, -14), .42)
    en_cuadro(tijeras(), .12, .765, 40, (14, -24, -36), .30)
    en_cuadro(play(), .87, .825, 38, (-14, -28, 12), .28)
    destello((0, 1.5, 2), (.14, -.26, 1), (3, 12), 260, 16, (5, 5, 0))


def tomas():
    fondo('#5B2BFF'); estudio('#5B2BFF', mira=(0, 0, 4))
    g = camara_cine(); g.rotation_euler.z = math.radians(30); g.location = (-2.3, 1.5, 0); asentar(g)
    p = celular(tmp, l1='De 14 tomas', l2='1 reel'); p.rotation_euler = [math.radians(a) for a in (78, 0, -16)]; p.location = (3.5, -3.2, 0); p.scale = (.74,) * 3; asentar(p, .25)
    camara((.4, 0, 4.2), dist=47, elev=13, lente=80, f=1.4, dy=.1, foco=(1, -2, 4))
    en_cuadro(claqueta(tmp), .82, .42, 50, (-12, -20, 12), .34)


def silencios():
    fondo('#FF2E74'); estudio('#FF2E74', mira=(0, 0, 1))
    o = onda(); o.rotation_euler = [math.radians(a) for a in (8, 0, 14)]; asentar(o, 1.2)
    t = tijeras(mango='#FFC800', abre=36); t.rotation_euler = [math.radians(a) for a in (10, -6, 20)]; t.location = (.7, -3.7, 0); t.scale = (.84,) * 3; asentar(t, 1.2)
    camara((0, -1.6, 1.4), dist=49, elev=58, lente=80, f=1.2, dy=.085, foco=(0, -1, 2))
    destello((.5, -2, 2), (-.1, -.17, 1), (7, 5), 1100, 15, (-2, 2, 0))


def _liquido(bolas, m, voxel=.07):
    """Funde una lista de (centro, radio) en una sola malla de pintura."""
    bm = bmesh.new()
    for p, r in bolas: bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r, matrix=Matrix.Translation(p))
    me = bpy.data.meshes.new('liquido'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('liquido', me); bpy.context.collection.objects.link(o); me.materials.append(m)
    return derretir(o, voxel=voxel, vueltas=15)


def _lengua(rnd, a, r0, largo, alto, gota):
    """Cadena de esferas que se adelgaza sobre una curva y termina en gota."""
    d = Vector((math.cos(a), math.sin(a), 0)); lado = Vector((-d.y, d.x, 0)) * rnd.uniform(-.9, .9)
    p0 = d * 6.3 + Vector((0, 0, .45)); p2 = p0 + d * largo + lado + Vector((0, 0, alto)); tope = 7.3
    v = p2.y * .766 + p2.z * .643
    if v > tope: p2.z -= (v - tope) / .643
    p2.x = max(p2.x, -7.2); p1 = p0 + d * largo * .3 + Vector((0, 0, max(p2.z, .6) * 1.15)) + lado * .2
    B = []; n = int(largo * 9) + 14
    for k in range(n + 1):
        t = k / n; p = p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t
        B.append((p, r0 * (1 - t) ** 1.5 + gota * .42 * t + .06 * math.sin(t * 9 + a)))
    B.append((p2 + (p2 - p1).normalized() * gota * .5, gota)); return B, p2, (p2 - p1).normalized()


def splash():
    import random; rnd = random.Random(7)
    fondo('#FFCC00'); estudio('#FFCC00', mira=(0, 0, 1.6))
    g = consola(tmp); g.rotation_euler = [math.radians(a) for a in (15, -8, 25)]; asentar(g, 1.2)
    camara((0, 0, 2), dist=46, elev=50, lente=80, f=1.6, dx=-.23, dy=.05, foco=(0, 0, 2))
    nar, cre = brillante('#FF5200', rug=.16), brillante('#FFF0D2', rug=.16)
    N, C, sueltas = [], [], []
    for k in range(26):     # charco y corona baja alrededor de la consola
        a = math.radians(-40 + 260 * k / 25 + rnd.uniform(-4, 4)); R = rnd.uniform(5.4, 6.7)
        N.append((Vector((math.cos(a) * R, math.sin(a) * R, rnd.uniform(.25, .6))), rnd.uniform(.55, .85)))
    angs = [-34, -14, 6, 24, 42, 58, 74, 90, 106, 122, 140, 158, 176, 196, 214]
    for i, g0 in enumerate(angs):
        a = math.radians(g0 + rnd.uniform(-5, 5)); atras = max(math.sin(a), 0)
        crema = i in (3, 8, 12)
        B, p, d = _lengua(rnd, a, rnd.uniform(.5, .8) * (.75 if crema else 1), rnd.uniform(1.6, 3.6), .5 + atras * rnd.uniform(2.2, 4.6) + rnd.uniform(0, .8), rnd.uniform(.3, .5))
        (C if crema else N).extend(B)
        if crema: N.append((B[0][0], .7))
        for j in range(rnd.randint(1, 3)):      # gotas que ya se soltaron de la punta
            q = p + d * rnd.uniform(.8, 2.6) + Vector((rnd.uniform(-.6, .6), rnd.uniform(-.3, .6), rnd.uniform(-.3, .7)))
            if q.y * .766 + q.z * .643 < 8.2 and q.x > -7.6: sueltas.append((q, d, rnd.uniform(.1, .3) * (1.4 if j == 0 else 1), crema or rnd.random() < .2))
    _liquido(N, nar); _liquido(C, cre, .06)
    for q, d, r, crema in sueltas:
        e = esfera(r, cre if crema else nar, q, (1, 1, rnd.uniform(1.15, 1.7))); e.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    for u, v, di, r in ((.445, .9, 13, .2), (.972, .1, 11, .17), (.4, .08, 16, .13)):   # delante, fuera de foco
        en_cuadro(esfera(r, nar, esc=(1, 1.3, 1)), u, v, di, (0, 0, rnd.uniform(0, 90)))
    destello((0, 1.5, 2), (.14, -.26, 1), (3, 12), 260, 16, (5, 5, 0))


def helado():
    import random; from objetos.frio import nieve, monton, cubo, helar_consola; rnd = random.Random(4)
    piso = fondo('#58BDF7', rug=.2); estudio('#58BDF7', mira=(0, 0, 1.6), clave=2300, contra=2300, ambiente=.4, halo=900)
    g = consola(tmp); g.rotation_euler = [math.radians(a) for a in (15, -8, 25)]; asentar(g, 1.9)
    camara((0, 0, 2.2), dist=50, elev=47, lente=80, f=1.3, dx=-.235, dy=.034, foco=(0, 0, 2.6))
    helar_consola(g, rnd)
    # ventisquero en el piso, alrededor y por debajo
    B = []
    for k in range(300):
        a = math.radians(rnd.uniform(0, 360)); R = 7.6 * math.sqrt(rnd.random()) + max(rnd.gauss(0, .5), 0); r = (1.05 if R < 6.4 else max(.2, 1.05 - (R - 6.4) * .5)) * rnd.uniform(.6, 1.05)
        B.append((Vector((math.cos(a) * R * .9, math.sin(a) * R, -.05)), r, .55))
    v = monton(B, .075, 5); v.modifiers['d'].strength = .26; v.modifiers['d'].texture.noise_scale = .5
    for k in range(90):   # migas de nieve regadas
        a = math.radians(rnd.uniform(0, 360)); R = rnd.uniform(6.6, 9.5); esfera(rnd.uniform(.04, .14), nieve(), (math.cos(a) * R * .92, math.sin(a) * R, .04), (1, 1, .8))
    for x, y, t, r in ((-6.6, -4.6, 1.5, 20), (-5.1, -6.3, 1.05, 55), (6.9, -5.2, 1.6, 35), (7.6, 2.6, 1.3, 70)):
        c = cubo(t, rnd); c.location = (x, y, .3); c.rotation_euler = (rnd.uniform(-.25, .25), rnd.uniform(-.25, .25), math.radians(r))
    cop = mat('#ffffff', rug=.8, luz=.55, variacion=0)
    for k in range(190):
        u, v_, di = rnd.random() ** .7, rnd.random(), rnd.uniform(16, 50)
        if (u < .46 and .2 < v_ < .66) or (u > .5 and rnd.random() < .6): continue   # ni sobre el texto ni tapando la consola
        en_cuadro(esfera(rnd.uniform(.018, .065), cop), u, v_, di)
    destello((0, 1.5, 2.6), (.14, -.26, 1), (3, 12), 260, 16, (5, 5, 0))


if __name__ == '__main__':
    n, sal = sys.argv[1:3]; e, m = float((sys.argv[3:4] or [1])[0]), int((sys.argv[4:5] or [128])[0]); w, h = (round(1920 * e), round(1080 * e)) if n in ('splash', 'helado') else (round(1080 * e), round(1920 * e))
    t = time.time(); nueva(); tamano(w, h); globals()[n](); sacar(sal, w, h, m); print(n, round(time.time() - t), 's')
