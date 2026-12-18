"""Comercial de la lata BizzCut: escenas fijas del storyboard, hechas con Blender Cycles.
.venv/bin/python lata.py <escena> salida.png [escala muestras]      escena: lata, hielo, caida, giro, golpe, tapa, cierre"""
import sys, os, time, math
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(AQUI, '../../kit/estilos/objeto-render'))
from r3d import *
import numpy as np
AQUI = os.path.dirname(os.path.abspath(__file__))
R, H0, H1 = 1.65, .62, 7.62           # radio y alto de la zona impresa
AGUA, FONDO = '#ffb01c', ('#19c3de', '#0584b4')


def malla(nombre, V, F, m, suave=True):
    """Malla grande desde numpy. F: (n,3) o (n,4)."""
    me = bpy.data.meshes.new(nombre); V = np.asarray(V, np.float32); F = np.asarray(F, np.int32); n, k = F.shape
    me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel()); me.loops.add(n * k); me.loops.foreach_set('vertex_index', F.ravel()); me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(0, n * k, k, dtype=np.int32)); me.polygons.foreach_set('use_smooth', np.full(n, suave)); me.update(calc_edges=True)
    o = bpy.data.objects.new(nombre, me); bpy.context.collection.objects.link(o)
    if m: me.materials.append(m)
    return o


# ---------- la lata ----------
def pintura():
    m = bpy.data.materials.new('etiqueta'); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; N, L = nt.nodes.new, nt.links.new; uv = N('ShaderNodeUVMap')
    def im(f, dato):
        t = N('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(AQUI, 'trabajo', f)); t.interpolation = 'Cubic'; L(uv.outputs[0], t.inputs[0])
        if dato: t.image.colorspace_settings.name = 'Non-Color'
        return t
    c, k = im('color.png', 0), im('metal.png', 1); L(c.outputs[0], p.inputs['Base Color'])
    # tinta sobre aluminio: lo blanco es metal desnudo, el naranja es metal teñido y lo negro es tinta
    sp = N('ShaderNodeSeparateColor'); sp.mode = 'HSV'; L(c.outputs[0], sp.inputs[0]); a = N('ShaderNodeMapRange'); a.inputs['From Min'].default_value = .1; a.inputs['From Max'].default_value = .6; a.inputs['To Max'].default_value = .82; L(sp.outputs[2], a.inputs[0]); L(a.outputs[0], p.inputs['Metallic'])
    r = N('ShaderNodeMapRange'); r.inputs['To Min'].default_value = .3; r.inputs['To Max'].default_value = .2; L(k.outputs[0], r.inputs[0]); L(r.outputs[0], p.inputs['Roughness'])
    n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 90; co = N('ShaderNodeTexCoord'); mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, .03); L(co.outputs['Object'], mp.inputs[0]); L(mp.outputs[0], n.inputs['Vector']); b = N('ShaderNodeBump'); b.inputs['Strength'].default_value = .035; b.inputs['Distance'].default_value = .02; L(n.outputs[0], b.inputs['Height']); L(b.outputs[0], p.inputs['Normal'])
    p.inputs['Coat Weight'].default_value = .55; p.inputs['Coat Roughness'].default_value = .06; return m


def lata(gotas=5200, semilla=1, seca=False, nieve=0):
    """Lata de 500 ml en pie, con el frente mirando a -Y. Devuelve el grupo."""
    al = metal('#d8dbe0', rug=.2, aniso=.5); S = 256; O = []
    a = np.linspace(0, 2 * np.pi, S + 1); z = np.linspace(H0, H1, 40); V = np.stack([np.repeat(R * np.sin(a)[None], 40, 0), np.repeat(-R * np.cos(a)[None], 40, 0), np.repeat(z[:, None], S + 1, 1)], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(39), np.arange(S), indexing='ij'); q = (i * (S + 1) + j).ravel(); F = np.stack([q, q + 1, q + S + 2, q + S + 1], 1)
    c = malla('cuerpo', V, F, pintura()); u = c.data.uv_layers.new(name='UVMap'); ang, alt = np.tile(a / (2 * np.pi) + .5, 40), np.repeat((z - H0) / (H1 - H0), S + 1); u.data.foreach_set('uv', np.stack([ang[F.ravel()], alt[F.ravel()]], 1).astype(np.float32).ravel()); u_img = c; O.append(c)
    for t in [n for n in c.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE']: t.extension = 'REPEAT'
    # fondo y cuello de aluminio
    base = [(.004, .42)] + [(x, .42 - .30 * (x / 1.08) ** 2) for x in np.linspace(.15, 1.08, 14)] + arco(1.17, .10, .09, 200, 340, 10) + [(1.27, .16), (1.33, .25), (1.42, .36), (1.52, .46), (1.6, .54), (1.64, .59), (R, H0)]
    cuello = [(R, H1), (1.645, H1 + .05), (1.62, H1 + .14), (1.57, H1 + .25), (1.5, H1 + .36), (1.43, H1 + .45), (1.385, H1 + .51), (1.37, H1 + .56), (1.375, H1 + .6)] + arco(1.39, H1 + .69, .085, -80, 180, 16) + [(1.30, H1 + .6), (1.285, H1 + .48), (1.27, H1 + .42), (1.235, H1 + .39), (1.2, H1 + .42), (1.17, H1 + .47), (1.12, H1 + .49), (.004, H1 + .49)]
    O += [torno(base, al, seg=256), torno(cuello, al, seg=256)]; zt = H1 + .49
    # tapa: boca marcada, remache y argolla
    boca = redondear([(-.34, -1.0), (.34, -1.0), (.42, -.2), (-.42, -.2)], [.3, .3, .34, .34], 12); O.append(tubo([(p.x, p.y, zt) for p, _ in boca], .012, metal('#8d9299', rug=.3), cerrado=True, suave=False))
    arg = prisma(redondear([(-.33, -.42), (.33, -.42), (.36, .72), (-.36, .72)], [.28, .28, .3, .3], 14), .075, .035, al, z=zt + .05); ho = prisma(rect(.4, .36, .16, 12, 0, .42), .3, .01, al, z=zt); restar(arg, [ho], .012); O += [arg, ho]
    O.append(torno([(.004, zt + .17), (.07, zt + .17), (.105, zt + .15), (.12, zt + .1), (.13, zt + .02)], al, seg=48)); O.append(tubo([(p.x, p.y, zt + .004) for p, _ in rect(1.5, 1.95, .72, 14)], .016, al, cerrado=True, suave=False))
    if not seca: O += condensa(gotas, semilla)
    return O


def condensa(n, semilla):
    """Frío de verdad: vaho finísimo por zonas, unas pocas gotas aplastadas e irregulares y dos o tres que se escurren."""
    g = np.random.default_rng(semilla); O = []; agua = vidrio('#ffffff', ior=1.33, rug=.0)
    def capa(z, a, r, alto, estira, U, W, irr):
        k = len(z); th, ph = np.arange(U) / U * 2 * np.pi, np.linspace(.15, np.pi / 2, W); sn, cs = np.sin(ph), np.cos(ph); f = np.array([(p * U + q, (p + 1) * U + q, (p + 1) * U + (q + 1) % U, p * U + (q + 1) % U) for p in range(W - 1) for q in range(U)])
        bor = 1 + irr * (np.sin(2 * th + g.uniform(0, 6.28, (k, 1))) * .6 + np.sin(3 * th + g.uniform(0, 6.28, (k, 1))) * .5); X = (sn[None, :, None] * bor[:, None] * np.cos(th)).reshape(k, -1); Y = (sn[None, :, None] * bor[:, None] * np.sin(th)).reshape(k, -1); Z = np.repeat(cs, U)[None]
        Y = Y * estira[:, None]; Z = Z * (1 - .22 * Y / np.maximum(estira[:, None], 1)); rr = np.where(z < H0, 1.62 - (H0 - z) * 1.1, R); t = np.stack([np.cos(a), np.sin(a), 0 * a], 1); no = np.stack([np.sin(a), -np.cos(a), 0 * a], 1); an = r[:, None] * X / rr[:, None]   # se curvan con la lata
        A = a[:, None] + an; H = rr[:, None] + r[:, None] * (Z * alto[:, None] - .02); V = np.stack([np.sin(A) * H, -np.cos(A) * H, z[:, None] + r[:, None] * Y], -1); F = (f[None] + np.arange(k)[:, None, None] * (U * W)).reshape(-1, 4); return malla('gotas', V.reshape(-1, 3), F, agua)
    k = n * 4; z, a = g.uniform(.66, H1, k), g.uniform(0, 2 * np.pi, k); zona = np.sin(2.1 * a + 1) * np.sin(1.3 * z) + .6 * np.sin(5 * a + 2.2 * z); q = g.uniform(-1.6, 1.4, k) < zona; z, a = z[q], a[q]; k = len(z); O.append(capa(z, a, g.uniform(.006, .017, k), g.uniform(.3, .5, k), np.ones(k), 7, 3, 0))
    k = n // 12; O.append(capa(g.uniform(.66, H1, k), g.uniform(0, 2 * np.pi, k), .018 + .04 * g.power(.6, k) ** 2, g.uniform(.28, .42, k), g.uniform(.95, 1.25, k), 16, 6, .13))
    k = 9; O.append(capa(g.uniform(1.2, 6.8, k), g.uniform(0, 2 * np.pi, k), g.uniform(.035, .055, k), g.uniform(.35, .45, k), g.uniform(2.2, 5, k), 16, 7, .05)); return O


# ---------- líquido ----------
def jugo(color=AGUA):
    m = mat(color, rug=.03, vidrio=.72, ior=1.35, sss=.0, variacion=0); p = m.node_tree.nodes['Principled BSDF'].inputs; p['Coat Weight'].default_value = .3; return m


def liquido(P, rad, m, voxel=.055, vueltas=6):
    """Funde miles de esferas en una sola piel lisa (puntos → volumen → malla)."""
    me = bpy.data.meshes.new('liq'); P = np.asarray(P, np.float32); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel()); at = me.attributes.new('rad', 'FLOAT', 'POINT'); at.data.foreach_set('value', np.asarray(rad, np.float32)); me.update()
    o = bpy.data.objects.new('liq', me); bpy.context.collection.objects.link(o); g = bpy.data.node_groups.new('liq', 'GeometryNodeTree'); g.interface.new_socket('G', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket('G', in_out='OUTPUT', socket_type='NodeSocketGeometry'); N, L = g.nodes.new, g.links.new
    i, s, mp, pv, vm, ss, sm, na = N('NodeGroupInput'), N('NodeGroupOutput'), N('GeometryNodeMeshToPoints'), N('GeometryNodePointsToVolume'), N('GeometryNodeVolumeToMesh'), N('GeometryNodeSetShadeSmooth'), N('GeometryNodeSetMaterial'), N('GeometryNodeInputNamedAttribute')
    na.data_type = 'FLOAT'; na.inputs[0].default_value = 'rad'; pv.resolution_mode = 'VOXEL_SIZE'; pv.inputs['Voxel Size'].default_value = voxel; vm.inputs['Threshold'].default_value = .12; sm.inputs['Material'].default_value = m
    L(i.outputs[0], mp.inputs['Mesh']); L(na.outputs[0], mp.inputs['Radius']); L(na.outputs[0], pv.inputs['Radius']); L(mp.outputs[0], pv.inputs['Points']); L(pv.outputs[0], vm.inputs['Volume']); L(vm.outputs[0], ss.inputs[0]); L(ss.outputs[0], sm.inputs[0]); L(sm.outputs[0], s.inputs[0])
    md = o.modifiers.new('g', 'NODES'); md.node_group = g; sv = o.modifiers.new('s', 'SMOOTH'); sv.iterations = vueltas; sv.factor = .5; return o


def ruido1(x, g, oct=((1, 1), (2, .5), (4, .3))):
    """Ruido suave y periódico en el ángulo."""
    y = 0 * x
    for f, a in oct:
        for k in range(1, 4): y = y + a * np.sin(x * f * k + g.uniform(0, 6.28)) * g.uniform(.3, 1) / k
    return y


def corona(g, r0=1.5, largo=3.2, dedos=13, abre=.35, sube=1.6, paso=.028, grosor=.066, arco_=(0, 2 * np.pi), hoyos=.5, estira=1):
    """Corona de líquido alrededor del eje Z: lámina delgada, borde grueso con dedos, hilos y gotas. Devuelve (puntos, radios)."""
    P, Q = [], []; nd = dedos; cen = np.sort(g.uniform(arco_[0], arco_[1], nd)); lon = g.uniform(.5, 1.25, nd) * largo; anc = g.uniform(.06, .13, nd); fase = [g.uniform(0, 6.28) for _ in range(8)]
    d = lambda a, c: (a - c + np.pi) % (2 * np.pi) - np.pi
    def L_(a): return .42 * largo * (1 + .28 * np.sin(3 * a + fase[0]) + .18 * np.sin(7 * a + fase[1])) + sum(l * .45 * np.exp(-np.abs(d(a, c)) / w) for c, l, w in zip(cen, lon, anc))
    def alt(a, t): return sube * (t ** 1.7) * (1 + .35 * np.sin(2 * a + fase[2])) + .28 * np.sin(4 * a + fase[3] + 3 * t) * t + .12 * np.sin(11 * a + fase[4] + 5 * t) * t
    def pt(a, x, t): e = 1 + abre * 0; return np.stack([(r0 + x * e) * np.cos(a + .1 * np.sin(3 * a + fase[5]) * t), (r0 + x * e) * np.sin(a + .1 * np.sin(3 * a + fase[5]) * t), alt(a, t)], -1)
    na = int((arco_[1] - arco_[0]) * (r0 + largo * 1.15) * estira / paso); A = np.linspace(arco_[0], arco_[1], na, endpoint=False); nx = int(largo * 1.5 * estira / paso); X = np.linspace(0, 1, nx)
    a, x = np.meshgrid(A, X, indexing='ij'); l = L_(a); lx = x * l; t = np.clip(lx / largo, 0, 1.4); hoyo = np.sin(5 * a + 4 * t + fase[6]) * np.sin(3.1 * a - 9 * t + fase[7]) + .5 * np.sin(17 * a + 13 * t); abre_h = (np.sin(3 * a + 5 * t + fase[6]) * np.sin(2 * a - 4 * t + fase[7]) > 1.02 - hoyos * .35 * t) & (x > .4) & (x < .84)
    gr = grosor * (.75 + .25 * np.cos(9 * a + 4 * t)) * (1 + 1.1 * np.exp(-((1 - x) / .05) ** 2)); ok = ~abre_h
    if arco_[1] - arco_[0] < 6.2: bo = np.minimum(a - arco_[0], arco_[1] - a); ok &= bo > .12 * x * (1 + np.sin(9 * x))
    P.append(pt(a, lx, t)[ok]); Q.append(gr[ok])
    for c, l, w in zip(cen, lon, anc):   # dedos: hilo que se adelgaza y termina en gota
        n = 70; s = np.linspace(0, 1, n); x0 = L_(np.array([c]))[0]; ext = g.uniform(.35, 1.0) * l * .55; xx = x0 * .85 + s * (ext + x0 * .15); cu = g.uniform(-.22, .22); p = pt(c + cu * s ** 2, xx, np.clip(xx / largo, 0, 2)); p[:, 2] += g.uniform(-.3, .5) * s ** 2
        rr = grosor * (2.3 - 1.5 * s + .35 * np.sin(s * g.uniform(9, 16))) ; rr = np.maximum(rr, grosor * .55); rr[-9:] = np.maximum(rr[-9:], grosor * g.uniform(1.5, 2.6) * np.sin(np.linspace(.35, 2.6, 9))); P.append(p); Q.append(rr)
        v = p[-1] - p[-8]; v /= np.linalg.norm(v)
        for _ in range(g.integers(2, 6)):
            q = p[-1] + v * g.uniform(.25, 1.7) + g.normal(0, .12, 3); P.append(q[None]); Q.append(np.array([g.uniform(.04, .13)]))
    return np.concatenate(P), np.concatenate(Q)


def cinta(g, r0=1.95, z0=1, z1=7, vueltas=1.5, a0=0, ancho=1.1, grosor=.07, paso=.03):
    """Cinta de líquido que se enrosca en la lata, rota en las puntas."""
    n = int(vueltas * 2 * np.pi * r0 / paso); s = np.linspace(0, 1, n); m = int(ancho / paso) + 1; w = np.linspace(-1, 1, m); S, W = np.meshgrid(s, w, indexing='ij'); f = g.uniform(0, 6.28, 6)
    a = a0 + S * vueltas * 2 * np.pi; an = ancho * .5 * np.sin(np.pi * np.clip(S, .02, .98)) ** .45 * (1 + .35 * np.sin(5 * a + f[0]) + .2 * np.sin(11 * a + f[1])); r = r0 + .45 * np.sin(2.3 * a + f[2]) * .5 + .35 * (1 - np.sin(np.pi * S)) + .25 * W * np.sin(3 * a + f[3]); z = z0 + (z1 - z0) * S + an * W + .2 * np.sin(4 * a + f[4])
    P = np.stack([r * np.cos(a), r * np.sin(a), z], -1); gr = grosor * (1 + 1.2 * np.exp(-((1 - np.abs(W)) / .12) ** 2)); ho = np.sin(6 * a + f[5]) * np.sin(5 * W + 3 * a) > .8; P, gr = [P[~ho]], [gr[~ho]]
    for _ in range(int(16 * vueltas)):   # hilos que se escapan hacia afuera
        k = g.integers(8, n - 8); lado = g.choice([0, m - 1]); p = np.stack([r[k, lado] * np.cos(a[k, lado]), r[k, lado] * np.sin(a[k, lado]), z[k, lado]]); tan = np.array([-np.sin(a[k, 0]), np.cos(a[k, 0]), .25]); out = np.array([np.cos(a[k, 0]), np.sin(a[k, 0]), g.uniform(-.2, .9) * (1 if lado else -1)]); L = g.uniform(.4, 1.6); u = np.linspace(0, 1, 46)[:, None]
        q = p + (tan * .8 * u + out * u ** 1.5) * L; rr = grosor * (2 - 1.3 * u[:, 0]); rr[-7:] = grosor * 2 * np.sin(np.linspace(.5, 2.5, 7)); P.append(q); gr.append(rr)
        for _ in range(g.integers(1, 5)): P.append((q[-1] + (q[-1] - q[-9]) * g.uniform(1, 6) + g.normal(0, .1, 3))[None]); gr.append(np.array([g.uniform(.035, .11)]))
    return np.concatenate(P), np.concatenate(gr)


def gira(P, rot, pos=(0, 0, 0)):
    M = np.array(Matrix.Rotation(math.radians(rot[2]), 3, 'Z') @ Matrix.Rotation(math.radians(rot[1]), 3, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 3, 'X')); return P @ M.T + np.array(pos)


# ---------- hielo y naranja ----------
def hielo(g, tam=.5, m=None):
    """Cubo de hielo gastado: caras apenas onduladas, cantos redondos y una nube blanca adentro."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2); e = np.array([1, g.uniform(.78, 1), g.uniform(.68, .95)]) * tam
    for v in bm.verts: v.co = Vector(np.array(v.co) * e * g.uniform(.84, 1.06, 3))
    me = bpy.data.meshes.new('hielo'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('hielo', me); bpy.context.collection.objects.link(o); me.materials.append(m or cubo()); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    b = o.modifiers.new('b', 'BEVEL'); b.width = tam * .34; b.segments = 5; b.limit_method = 'NONE'; u = o.modifiers.new('u', 'SUBSURF'); u.subdivision_type = 'SIMPLE'; u.levels = u.render_levels = 2; t = bpy.data.textures.new('t', 'CLOUDS'); t.noise_scale = tam * 1.1; d = o.modifiers.new('d', 'DISPLACE'); d.texture = t; d.strength = tam * .16; d.mid_level = .5; d.texture_coords = 'LOCAL'; w = o.modifiers.new('s', 'SMOOTH'); w.iterations = 3; w.factor = .5
    return o


_cu = {}
def cubo(tinte='#ffffff'):
    """Hielo: vidrio de IOR 1,31 con un volumen blanco muy tenue, más denso en el centro."""
    if tinte in _cu: return _cu[tinte]
    m = vidrio(tinte, ior=1.31, rug=.025); nt = m.node_tree; N, L = nt.nodes.new, nt.links.new; out = nt.nodes['Material Output']; v = N('ShaderNodeVolumeScatter'); v.inputs['Color'].default_value = (.95, .98, 1, 1); co = N('ShaderNodeTexCoord'); ln = N('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; L(co.outputs['Object'], ln.inputs[0]); n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 5; n.inputs['Detail'].default_value = 4; L(co.outputs['Object'], n.inputs['Vector'])
    a = N('ShaderNodeMapRange'); a.inputs['From Min'].default_value = .05; a.inputs['From Max'].default_value = .42; a.inputs['To Min'].default_value = 1; a.inputs['To Max'].default_value = 0; L(ln.outputs['Value'], a.inputs[0]); b = N('ShaderNodeMapRange'); b.inputs['From Min'].default_value = .42; b.inputs['From Max'].default_value = .68; b.inputs['To Max'].default_value = 3.2; v.inputs['Anisotropy'].default_value = .5; L(n.outputs[0], b.inputs[0]); x = N('ShaderNodeMath'); x.operation = 'MULTIPLY'; L(a.outputs[0], x.inputs[0]); L(b.outputs[0], x.inputs[1]); L(x.outputs[0], v.inputs['Density']); L(v.outputs[0], out.inputs['Volume']); _cu[tinte] = m; return m


def mundo(arriba=FONDO[0], abajo=FONDO[1], fuerza=1.0):
    """Fondo limpio para la cámara, SIN viñeta: un degradado suave de arriba abajo. Lo que reflejan los objetos es un estudio claro."""
    w = bpy.context.scene.world; nt = w.node_tree; N, L = nt.nodes.new, nt.links.new; bg = nt.nodes['Background']; out = nt.nodes['World Output']
    tc = N('ShaderNodeTexCoord'); se = N('ShaderNodeSeparateXYZ'); ra = N('ShaderNodeValToRGB'); e = ra.color_ramp.elements; e[0].position, e[1].position = .08, .92; e[0].color, e[1].color = lin(abajo), lin(arriba); L(tc.outputs['Window'], se.inputs[0]); L(se.outputs[1], ra.inputs[0]); cam = N('ShaderNodeBackground'); L(ra.outputs[0], cam.inputs[0])
    bg.inputs[0].default_value = lin('#58b9d6'); bg.inputs[1].default_value = .55 * fuerza; lp = N('ShaderNodeLightPath'); mx = N('ShaderNodeMixShader'); mxm = N('ShaderNodeMath'); mxm.operation = 'MAXIMUM'
    tr = N('ShaderNodeMath'); tr.operation = 'MULTIPLY'; tr.inputs[1].default_value = .85; L(lp.outputs['Is Transmission Ray'], tr.inputs[0]); L(lp.outputs['Is Camera Ray'], mxm.inputs[0]); L(tr.outputs[0], mxm.inputs[1]); L(mxm.outputs[0], mx.inputs[0]); L(bg.outputs[0], mx.inputs[1]); L(cam.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs[0])


def luces(mira=(0, 0, 4), k=1.0):
    softbox((-12, -8, 9), mira, (5, 16), 3300 * k, '#fff4e6'); softbox((13, -3, 6), mira, (2.4, 16), 2400 * k); softbox((-9, 12, 8), mira, (4, 14), 2300 * k, '#9defff'); softbox((10, 12, 10), mira, (5, 12), 2300 * k, '#ffd0a0'); softbox((0, -4, 20), mira, (12, 8), 1500 * k); softbox((-4, -20, 6), mira, (9, 14), 1500 * k); softbox((0, 2, -12), mira, (14, 8), 900 * k, '#8fe4ff')


# ---------- escenas ----------
def e_lata():
    grupo(lata()); luces(); mundo(); camara((0, 0, 4.15), dist=34, elev=4, lente=75)


_nar = {}
def naranja(g, media=False, rad=1.05):
    """Rodaja de naranja: corteza, blanco y gajos con pulpa, pintados por código."""
    f = os.path.join(AQUI, 'trabajo', 'naranja.png')
    if not os.path.exists(f):
        n = 1200; y, x = np.mgrid[0:n, 0:n] / (n / 2) - 1; r, a = np.hypot(x, y), np.arctan2(y, x); q = np.random.default_rng(5); G = 11
        a2 = a + .05 * np.sin(5 * a + 1); b = np.abs((a2 * G / (2 * np.pi)) % 1 - .5) * 2; gajo = np.clip((1 - b) * r * 9 - .55, 0, 1) * np.clip((.85 - r) * 22, 0, 1) * np.clip((r - .06) * 14, 0, 1)
        cel = np.full((n, n), 9.); k = 1500; pr, pa = .86 * np.sqrt(q.uniform(0, 1, k)), q.uniform(-np.pi, np.pi, k)
        for u, v in zip(pr, pa):   # bolsitas de jugo alargadas hacia el centro
            cx, cy = u * np.cos(v), u * np.sin(v); w = .12; X0, X1, Y0, Y1 = [int(np.clip((c + 1) * n / 2, 0, n)) for c in (cx - w, cx + w, cy - w, cy + w)]; sx, sy = x[Y0:Y1, X0:X1] - cx, y[Y0:Y1, X0:X1] - cy; al, pe = sx * np.cos(v) + sy * np.sin(v), -sx * np.sin(v) + sy * np.cos(v); cel[Y0:Y1, X0:X1] = np.minimum(cel[Y0:Y1, X0:X1], np.hypot(al * .42, pe))
        c = np.clip(cel / .034, 0, 1); pulpa = np.array([255, 128, 8]) * (1 - .0 * c[..., None]) + np.stack([0 * c, 62 * c, 34 * c], -1); pith = np.array([255, 226, 168.]); cor = np.array([255, 104, 0.]); im = pith + (pulpa - pith) * gajo[..., None]; t = np.clip((r - .925) * 60, 0, 1)[..., None]; im = im * (1 - t) + cor * t
        img = bpy.data.images.new('nar', n, n); img.pixels.foreach_set(np.concatenate([np.clip(im, 0, 255) / 255, np.ones((n, n, 1))], -1).astype(np.float32).ravel()); img.filepath_raw = f; img.file_format = 'PNG'; img.save()
    if 'm' not in _nar:
        m = mat('#ff8a10', rug=.16, sss=.35, sss_esc=.18, sss_r=(1, .45, .1), capa=.7, variacion=0); nt = m.node_tree; p = nt.nodes['Principled BSDF']; N, L = nt.nodes.new, nt.links.new; co = N('ShaderNodeTexCoord'); mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.5 / rad,) * 3; mp.inputs['Location'].default_value = (.5, .5, 0); t = N('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); t.extension = 'EXTEND'; L(co.outputs['Object'], mp.inputs[0]); L(mp.outputs[0], t.inputs[0]); L(t.outputs[0], p.inputs['Base Color']); L(t.outputs[0], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = .12; b = N('ShaderNodeBump'); b.inputs['Strength'].default_value = .35; b.inputs['Distance'].default_value = .03; L(t.outputs[0], b.inputs['Height']); L(b.outputs[0], p.inputs['Normal']); _nar['m'] = m
    cont = [(Vector((rad * math.cos(t), rad * math.sin(t))), Vector((math.cos(t), math.sin(t)))) for t in np.linspace(0, 2 * np.pi, 120, endpoint=False)]
    o = prisma(cont, .26, .05, _nar['m'], z=-.13)
    if media: k = prisma(rect(4, 2.4, .02, 2, 0, -1.2), 1, .01, _nar['m'], z=-.5); restar(o, [k], .02); k.parent = o
    return o


def suelta(o, pos, rot): o.location = pos; o.rotation_euler = [math.radians(a) for a in rot]; return o


def polvo(g, n, caja, r=(.02, .09), m=None):
    """Gotas sueltas en el aire, un poco ovaladas."""
    V, F, k = [], [], 0; U, W = 14, 8; th, ph = np.arange(U) / U * 2 * np.pi, np.linspace(.001, np.pi - .001, W); B = np.stack([np.outer(np.sin(ph), np.cos(th)), np.outer(np.sin(ph), np.sin(th)), np.repeat(np.cos(ph)[:, None], U, 1)], -1).reshape(-1, 3); f = np.array([(a * U + b, a * U + (b + 1) % U, (a + 1) * U + (b + 1) % U, (a + 1) * U + b) for a in range(W - 1) for b in range(U)])
    P = np.stack([g.uniform(*c, n) for c in caja], 1); rr = r[0] + (r[1] - r[0]) * g.power(.5, n) ** 2; V = P[:, None] + rr[:, None, None] * B[None] * g.uniform(.8, 1.25, (n, 1, 3)); return malla('polvo', V.reshape(-1, 3), (f[None] + np.arange(n)[:, None, None] * len(B)).reshape(-1, 4), m or jugo())


def e_golpe():
    """La toma grande: la lata en el aire y todo explota alrededor."""
    g = np.random.default_rng(12); L = grupo(lata(gotas=3600), rot=(0, 0, 0)); L.rotation_euler = (math.radians(7), math.radians(19), math.radians(9)); L.location = (-1.28, 0, .12); m = jugo(); P, Q = [], []
    for k, (lar, ded, su, rot, pos, r0) in enumerate([(4.3, 17, 1.5, (74, 8, 20), (0, 1.1, 4.4), 1.3), (3.4, 14, -1.0, (112, -14, 70), (.1, .9, 4.0), 1.2), (2.7, 11, 1.2, (62, 24, 160), (.2, .3, 2.6), 1.5)]):
        p, q = corona(g, r0=r0, largo=lar, dedos=ded, sube=su, estira=1.28); p[:, 1] *= 1.28; P.append(gira(p, rot, pos)); Q.append(q)
    liquido(np.concatenate(P), np.concatenate(Q), m, voxel=.05)
    polvo(g, 150, ((-5.2, 5.2), (-3, 3), (-4, 12.5)), (.02, .12), m); polvo(g, 60, ((-4.6, 4.6), (-5, 1), (-3, 12)), (.02, .09), vidrio(ior=1.33, rug=0))
    for pos, t in [((-3.3, -1, 8.6), .5), ((3.5, .2, 9.6), .62), ((-3.6, .5, 5.2), .48), ((3.7, -1.2, 2.4), .55), ((-2.9, -1.6, -.4), .62), ((2.0, -1.9, -1.2), .5), ((-1.7, 1.5, 10.9), .5), ((1.0, 1, 11.9), .38), ((4.2, 1, 6.0), .4), ((-4.4, 1.5, 2.0), .36), ((3.4, -3.5, -2.6), .5), ((-4.0, -3.2, 11.2), .42)]: suelta(hielo(g, t), pos, g.uniform(0, 360, 3))
    for me, pos, rot in [(0, (-2.7, .9, 7.3), (70, -22, 10)), (1, (3.1, .9, 7.9), (72, -34, -20)), (0, (2.75, .9, 2.0), (66, 25, -16)), (1, (-3.2, -.6, .9), (96, 120, 10))]: suelta(naranja(g, me), pos, rot)
    luces(k=1.15); mundo(); camara((0, 0, 4.2), dist=32, elev=3, lente=66, f=1.2, foco=(0, -1.6, 4.2))


def cama(g, n, caja, piso, hueco=None, tam=(.42, .8), tinte=None):
    """Hielo picado: 20 trozos distintos repetidos por copia (comparten malla, no llenan la memoria)."""
    ms = tinte or [cubo(), cubo('#f4fcff')]; bases = [hielo(g, t, ms[k % len(ms)]) for k, t in enumerate(g.uniform(*tam, 20))]; bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); M = []
    for b in bases: M.append(bpy.data.meshes.new_from_object(b.evaluated_get(dg))); bpy.data.objects.remove(b)
    paso = tam[1] * 1.28; nx, ny = int((caja[0][1] - caja[0][0]) / paso), int((caja[1][1] - caja[1][0]) / paso); k = 0
    for capa_ in range(2):
        for a in range(nx):
            for b in range(ny):
                x, y = caja[0][0] + (a + .5 * capa_ + g.uniform(-.22, .22)) * paso, caja[1][0] + (b + .5 * capa_ + g.uniform(-.22, .22)) * paso; z = piso(x, y) - capa_ * tam[1] * .9 + g.uniform(-.12, .16); z = hueco(x, y, z) if hueco else z; k += 1
                o = bpy.data.objects.new('h', M[k % 20]); bpy.context.collection.objects.link(o); o.location = (x, y, z); o.rotation_euler = g.uniform(0, 6.28, 3); o.scale = (g.uniform(.85, 1.1),) * 3


def acostar(L, d, n, centro):
    """Acuesta la lata: d = hacia dónde apunta la tapa, n = hacia dónde mira el frente."""
    d = Vector(d).normalized(); n = Vector(n); n = (n - d * n.dot(d)).normalized(); y = -n; x = y.cross(d); M = Matrix((x, y, d)).transposed(); L.rotation_euler = M.to_euler(); L.location = Vector(centro) - d * 4.15; return d


def e_caida():
    """La lata recién caída en el hielo picado, vista casi desde arriba."""
    g = np.random.default_rng(4); L = grupo(lata(gotas=4600)); d = acostar(L, (.5, .86, .10), (-.05, -.5, .87), (0, 0, .85)); ux, uy = d.x, d.y
    def hueco(x, y, z):
        a = x * ux + y * uy; b = abs(-x * uy + y * ux)
        return min(z, .85 - 1.1 - .35 - .9 * (1 - min(1, b / 1.9))) if b < 1.95 and abs(a) < 4.7 else z
    cama(g, 900, ((-6.5, 6.5), (-9, 16)), lambda x, y: -.1 + .25 * math.sin(x * .9 + 1) * math.cos(y * .7), hueco, tam=(.6, 1.1))
    p = prisma(rect(60, 80, 1, 4), .3, .05, mat('#7fe3f7', rug=.5, luz=1.0, variacion=0), z=-2.3)
    P, Q = corona(g, r0=1.2, largo=3.0, dedos=15, sube=2.0, estira=1.5); P = P * [1.0, 1.6, 1]; a = math.atan2(-ux, uy); liquido(gira(P, (0, 0, math.degrees(a)), (0, 0, -.35)), Q, jugo(), voxel=.05)
    suelta(naranja(g), (-2.9, 3.6, 1.0), (14, 12, 20)); suelta(naranja(g, 1), (2.9, -3.9, 1.0), (22, -10, 130)); ms = cubo()
    for k in range(12):
        b, a = g.choice([-1, 1]) * g.uniform(2.7, 4.2), g.uniform(-6, 5); suelta(hielo(g, g.uniform(.22, .42), ms), (a * ux + b * uy, a * uy - b * ux, g.uniform(1.6, 3)), g.uniform(0, 360, 3))
    polvo(g, 130, ((-4.5, 4.5), (-7, 7), (1.2, 6)), (.02, .1), jugo())
    softbox((-9, -5, 13), (0, 0, 0), (6, 12), 3300, '#fff4e6'); softbox((9, 9, 9), (0, 0, 0), (4, 13), 3300, '#ffd9b0'); softbox((2, -15, 10), (0, 0, 0), (10, 4), 1700); mundo(); camara((0, .1, .9), dist=32, elev=63, lente=66, f=1.4, foco=(0, 0, 2.3))


def e_hielo():
    """Muy de cerca: rodajas de naranja y hielo cayendo."""
    g = np.random.default_rng(8); cama(g, 620, ((-5, 5), (-5, 7)), lambda x, y: -.5 - .02 * max(0, y - 3) ** 2 + .25 * math.sin(x * 1.7), tam=(.5, .95)); prisma(rect(60, 80, 1, 4), .3, .05, mat('#7fe3f7', rug=.5, luz=1.0, variacion=0), z=-2.4).visible_camera = False
    suelta(naranja(g, rad=1.05), (-.9, -1.2, 2.5), (52, 14, 10)); suelta(naranja(g, 1), (1.5, .8, 5.1), (70, -24, 200)); suelta(naranja(g, 1), (1.7, -2.6, .5), (30, 18, 40))
    P, Q = corona(g, r0=.5, largo=2.2, dedos=12, sube=2.2); liquido(P + [-.8, -.6, -.2], Q, jugo(), voxel=.045)
    ms = cubo()
    for k in range(17): suelta(hielo(g, g.uniform(.2, .6), ms), (g.uniform(-2.8, 2.8), g.uniform(-3, 2), g.uniform(1.5, 7.6)), g.uniform(0, 360, 3))
    polvo(g, 130, ((-3, 3), (-3, 3), (.6, 7.5)), (.015, .08), jugo()); luces((0, 0, 1), 1); mundo(); camara((0, 0, 2.5), dist=20, elev=20, lente=70, f=.8, foco=(-.9, -1.4, 2.5))


def e_anillo():
    """Desde arriba: la tapa en primer plano y el líquido abierto en anillo."""
    g = np.random.default_rng(21); L = grupo(lata(gotas=3600)); d = acostar(L, (-.30, -.42, .86), (.1, -.9, -.3), (.1, 0, 4.2)); m = jugo(); P, Q = [], []
    for lar, ded, su, h, r0 in [(3.7, 19, 1.3, 1.5, 1.55), (2.6, 12, -1.4, 0.5, 1.5)]: p, q = corona(g, r0=r0, largo=lar, dedos=ded, sube=su); P.append(p + [0, 0, h]); Q.append(q)
    P = np.concatenate(P) @ np.array(L.rotation_euler.to_matrix()).T + np.array(L.location); liquido(P, np.concatenate(Q), m, voxel=.05)
    polvo(g, 130, ((-5, 5), (-3, 3), (-3.5, 12)), (.02, .11), m)
    for k in range(10): suelta(hielo(g, g.uniform(.3, .6)), (g.choice([-1, 1]) * g.uniform(2.4, 4.2), g.uniform(-2.5, 2), g.uniform(-3, 11.5)), g.uniform(0, 360, 3))
    suelta(naranja(g), (-3.3, 1.4, 3.6), (74, 18, 12)); suelta(naranja(g, 1), (-3.0, .6, -.6), (70, -30, 160)); luces(k=1.1); mundo(); camara((0, 0, 4.2), dist=31, elev=14, lente=66, f=1.0, foco=(-1.2, -2.4, 7))


def e_zoom():
    """Pegados a la etiqueta: gotas de frío sobre el símbolo."""
    grupo(lata(gotas=6500, semilla=3), rot=(0, 0, 8)); luces(k=1.05); mundo(); camara((0, -1.6, 4.65), dist=10.5, elev=6, azimut=-10, lente=70, f=.5, foco=(-.2, -1.62, 4.7), giro=-10)


def e_cierre():
    """Cierre limpio: la lata de pie sobre agua, con espacio para el texto."""
    g = np.random.default_rng(31); grupo(lata(gotas=4600), rot=(0, 0, -10)); P, Q = corona(g, r0=1.5, largo=2.3, dedos=15, sube=1.35); liquido(gira(P, (0, 0, 52)) * [1.15, 1, 1] + [0, 0, .0], Q, jugo(), voxel=.045)
    cama(g, 420, ((-6.5, 6.5), (-5, 5)), lambda x, y: -.75 - .035 * x * x - .03 * max(0, y) ** 2, lambda x, y, z: min(z, -.75) if math.hypot(x, y) < 2.1 else z, tam=(.5, .95)); prisma(rect(40, 30, 1, 4), .3, .05, mat('#7fe3f7', rug=.5, luz=1.0, variacion=0), z=-3.2).visible_camera = False
    for pos, t in [((-2.7, -1.2, .2), .62), ((-3.6, .6, .25), .5), ((2.8, -.8, .2), .6), ((3.7, .9, .2), .45), ((2.2, -2.4, .05), .38), ((-1.9, -2.8, .05), .34)]: suelta(hielo(g, t), pos, g.uniform(0, 360, 3))
    suelta(naranja(g), (2.75, 1.4, 1.0), (72, 12, 20)); suelta(naranja(g, 1), (-2.9, 1.3, .7), (78, -8, -14)); luces(k=1.1); mundo(); camara((0, 0, 6.2), dist=32, elev=8, lente=62, f=1.4, foco=(0, -1.6, 4))


def e_giro():
    """La lata gira y el líquido se le enrosca."""
    g = np.random.default_rng(9); L = grupo(lata(gotas=3800)); L.rotation_euler = (math.radians(-12), math.radians(-24), math.radians(-28)); ej = L.rotation_euler.to_matrix(); L.location = -(ej @ Vector((0, 0, 4.15))) + Vector((0, 0, 4.2)); P, Q = [], []
    for a, z0, z1, v, an, r0 in [(-.6, .2, 6.6, 1.55, 1.5, 2.2), (2.2, 1.2, 8.6, 1.1, 1.0, 2.7)]: p, q = cinta(g, r0, z0, z1, v, a, an); P.append(p); Q.append(q)
    p, q = corona(g, r0=1.5, largo=2.6, dedos=12, sube=-1.5); P.append(p * [1, 1, 1] + [0, 0, 1.2]); Q.append(q); P = np.concatenate(P); P = P @ np.array(ej).T + np.array(L.location)
    m = jugo(); liquido(P, np.concatenate(Q), m, voxel=.05); polvo(g, 130, ((-5, 5), (-3, 3), (-3.5, 12)), (.02, .11), m)
    for k in range(9): suelta(hielo(g, g.uniform(.3, .6)), (g.choice([-1, 1]) * g.uniform(2.6, 4.4), g.uniform(-2.5, 2), g.uniform(-3, 11.5)), g.uniform(0, 360, 3))
    suelta(naranja(g, 1), (3.3, .9, 6.9), (78, -30, 12)); suelta(naranja(g), (3.2, .9, -.9), (64, -20, 20)); luces(k=1.15); mundo(); camara((0, 0, 4.2), dist=34, elev=8, lente=66, f=1.2, foco=(0, -1.6, 4.2))


def e_prueba():
    """Gotas y hielo de cerca."""
    g = np.random.default_rng(2); grupo(lata(gotas=5000), rot=(0, 0, 6)); [suelta(hielo(g, t), p, g.uniform(0, 360, 3)) for p, t in [((-2.5, -1, 2.2), .62), ((2.5, -1.2, 5.6), .55), ((2.3, -.6, 2.4), .7), ((-2.4, -.4, 6.2), .45)]]; luces(); mundo(); camara((0, 0, 4.1), dist=22, elev=5, lente=72)


ESC = {k[2:]: v for k, v in globals().items() if k.startswith('e_')}
if __name__ == '__main__':
    n, sal = sys.argv[1:3]; e, m = float((sys.argv[3:4] or [.5])[0]), int((sys.argv[4:5] or [48])[0]); t = time.time(); s = nueva(); s.render.threads = 7; aj = lambda *_: setattr(s.cycles, 'transmission_bounces', 18) or setattr(s.cycles, 'max_bounces', 20) or setattr(s.cycles, 'volume_bounces', 4); bpy.app.handlers.render_init.append(aj); ESC[n](); W, H = getattr(sys.modules[__name__], 'TAM', (1080, 1920))
    sacar(sal, round(W * e), round(H * e), m, vista='Standard'); print(n, round(time.time() - t), 's', flush=True); os._exit(0)
