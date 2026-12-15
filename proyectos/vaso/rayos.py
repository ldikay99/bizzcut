"""Rayos desde el sol: atraviesan el vidrio y el agua (Snell + Fresnel) y se anota dónde caen en la mesa."""
import numpy as np, math, random, os
from multiprocessing import get_context
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import bpy
X0, X1, Y0, Y1, PX = -3.0, 13.0, -13.0, 3.0, 1400          # zona de la mesa y resolución
IOR = [(1.514, 1.3305), (1.522, 1.3335), (1.534, 1.3385)]  # vidrio y agua para rojo, verde y azul


def _arbol(o):
    dg = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles(); V = [v.co.copy() for v in me.vertices]; N = [v.normal.copy() for v in me.vertices]
    T = [tuple(t.vertices) for t in me.loop_triangles]; return BVHTree.FromPolygons(V, T), V, N, T


def _normal(A, i, p):   # normal suave: interpola la de los tres vértices
    _, V, N, T = A; a, b, c = T[i]; v0, v1, v2 = V[b] - V[a], V[c] - V[a], p - V[a]
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1); q = d00 * d11 - d01 * d01
    if abs(q) < 1e-14: return N[a]
    v = (d11 * d20 - d01 * d21) / q; w = (d00 * d21 - d01 * d20) / q; return (N[a] * (1 - v - w) + N[b] * v + N[c] * w).normalized()


def _tanda(a):
    canal, parte, partes, n = a; G, W, d, U, Vv, radio, tapa = _E; img = np.zeros((PX, PX)); rnd = random.Random(canal * 99 + parte).random; nv, na = IOR[canal]
    for k in range(parte, n, partes):
        # malla pareja sobre la silueta, con una pizca de azar
        gx, gy = (k % _L + rnd()) / _L, (k // _L + rnd()) / _L; u, v = -2.3 + 4.6 * gx, -2.6 + 8.6 * gy
        if tapa(u, v): continue
        t, r = rnd() * 6.2832, radio * math.sqrt(rnd()); dr = (-d + U * (r * math.cos(t)) + Vv * (r * math.sin(t))).normalized()
        p = d * 20 + U * u + Vv * v; enG = enW = False; toco = False
        for _ in range(24):
            hg, hw = G[0].ray_cast(p, dr), W[0].ray_cast(p, dr); dg = hg[3] if hg[0] else 1e9; dw = hw[3] if hw[0] else 1e9; dm = -p.z / dr.z if dr.z < 0 else 1e9
            m = min(dg, dw, dm)
            if m > 1e8: break
            if m == dm:
                if toco:
                    q = p + dr * dm; i, j = int((q.x - X0) / (X1 - X0) * PX), int((q.y - Y0) / (Y1 - Y0) * PX)
                    if 0 <= i < PX and 0 <= j < PX: img[j, i] += 1
                break
            toco = True; vid = dg <= dw; h, A = (hg, G) if vid else (hw, W)
            n1 = nv if enG else na if enW else 1.0; eG, eW = (not enG, enW) if vid else (enG, not enW); n2 = nv if eG else na if eW else 1.0
            q = h[0]
            if n1 == n2: enG, enW = eG, eW; p = q + dr * 1e-4; continue
            N = _normal(A, h[2], q); c = -dr.dot(N)
            if c < 0: N = -N; c = -c
            e = n1 / n2; s2 = e * e * (1 - c * c)
            if s2 >= 1: F = 1
            else:
                ct = math.sqrt(1 - s2); F = .5 * (((n1 * c - n2 * ct) / (n1 * c + n2 * ct)) ** 2 + ((n1 * ct - n2 * c) / (n1 * ct + n2 * c)) ** 2)
            if rnd() < F: dr = (dr + N * (2 * c)).normalized()
            else: dr = (dr * e + N * (e * c - ct)).normalized(); enG, enW = eG, eW
            p = q + dr * 1e-4
    return canal, img


def mancha(vidrio_, agua, d, q, radio, tapa, ruta, n=1_000_000, procesos=6):
    global _E, _L
    bpy.context.view_layer.update(); _L = int(math.sqrt(n)); n = _L * _L; _E = (_arbol(vidrio_), _arbol(agua), d, q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0)), radio, tapa)
    T = np.zeros((3, PX, PX)); partes = procesos * 3
    with get_context('fork').Pool(procesos) as P:
        for c, im in P.imap_unordered(_tanda, [(c, k, partes, n) for c in range(3) for k in range(partes)]): T[c] += im
    # rayos → luz por área, comparada con la del sol de frente
    T *= (4.6 * 8.6 / n) / (((X1 - X0) / PX) * ((Y1 - Y0) / PX))
    k = np.exp(-.5 * (np.arange(-3, 4) / .8) ** 2); k /= k.sum()
    for c in range(3):
        T[c] = np.apply_along_axis(lambda f: np.convolve(f, k, 'same'), 0, T[c]); T[c] = np.apply_along_axis(lambda f: np.convolve(f, k, 'same'), 1, T[c])
    np.save(ruta, T.astype('f4')); return T


def como_imagen(T):
    im = bpy.data.images.new('mancha', PX, PX, float_buffer=True, is_data=True); a = np.ones((PX, PX, 4), 'f4'); a[..., :3] = np.moveaxis(T, 0, -1); im.pixels.foreach_set(a.ravel()); im.pack(); return im
