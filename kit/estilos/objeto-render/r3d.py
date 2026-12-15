"""Estudio de fotos en 3D: materiales, luces, cámara y formas base (Blender Cycles por CPU).
La luz se calcula de verdad; por eso las piezas parecen foto o modelo de imagen.
Unidades: 1 = 100 px del diseño. Z hacia arriba; el piso está en z=0."""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

AQUI = os.path.dirname(os.path.abspath(__file__))


# ---------- escena ----------
def nueva():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.render.threads_mode = 'FIXED'; s.render.threads = 6
    w = bpy.data.worlds.new('m'); s.world = w; w.use_nodes = True
    return s


def lin(hexa):
    h = hexa.lstrip('#')
    f = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return tuple(f(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1,)


# ---------- materiales ----------
_mats = {}


def mat(color='#222222', rug=.4, metal=0, capa=0, capa_rug=.05, sss=0, sss_r=(1, .4, .2), sss_esc=.3, vidrio=0, ior=1.5,
        luz=0, luz_color=None, grano=0, grano_esc=60, variacion=.06, aniso=0, terciopelo=0, img=None, alfa=False, img_luz=0):
    k = repr(locals())
    if k in _mats and _mats[k].name in bpy.data.materials: return _mats[k]
    m = bpy.data.materials.new('m'); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']; I = p.inputs
    I['Base Color'].default_value = lin(color); I['Roughness'].default_value = rug; I['Metallic'].default_value = metal
    I['Coat Weight'].default_value = capa; I['Coat Roughness'].default_value = capa_rug
    I['Subsurface Weight'].default_value = sss; I['Subsurface Radius'].default_value = sss_r; I['Subsurface Scale'].default_value = sss_esc
    I['Transmission Weight'].default_value = vidrio; I['IOR'].default_value = ior
    I['Anisotropic'].default_value = aniso; I['Sheen Weight'].default_value = terciopelo
    if luz:
        I['Emission Color'].default_value = lin(luz_color or color); I['Emission Strength'].default_value = luz
    co = nt.nodes.new('ShaderNodeTexCoord')
    if variacion:   # huellas y desgaste muy leves: nada en la vida real brilla parejo
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = .9; n.inputs['Detail'].default_value = 6
        r = nt.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value = max(rug - variacion, .01); r.inputs['To Max'].default_value = rug + variacion
        nt.links.new(co.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs[0], r.inputs['Value']); nt.links.new(r.outputs[0], I['Roughness'])
    if grano:       # textura fina de plástico inyectado
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = grano_esc; n.inputs['Detail'].default_value = 3
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = grano; b.inputs['Distance'].default_value = .02
        nt.links.new(co.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs[0], b.inputs['Height']); nt.links.new(b.outputs[0], I['Normal'])
    if img:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(img, check_existing=True)
        t.interpolation = 'Cubic'; t.extension = 'CLIP'
        if img_luz:
            nt.links.new(t.outputs[0], I['Emission Color']); I['Emission Strength'].default_value = img_luz
        else:
            nt.links.new(t.outputs[0], I['Base Color'])
        if alfa: nt.links.new(t.outputs[1], I['Alpha'])
    _mats[k] = m
    return m


# recetas probadas
def plastico(c, **k): return mat(c, **{**dict(rug=.42, grano=.12, grano_esc=70), **k})
def brillante(c, **k): return mat(c, **{**dict(rug=.28, capa=1, capa_rug=.03, variacion=.04), **k})          # juguete, laca
def goma(c, **k): return mat(c, **{**dict(rug=.5, sss=.35, sss_esc=.25, sss_r=(1, .5, .3), variacion=.05), **k})  # silicona
def metal(c='#c9ccd2', **k): return mat(c, **{**dict(metal=1, rug=.24, aniso=.6), **k})
def cromo(c='#f2f3f5', **k): return mat(c, **{**dict(metal=1, rug=.06, variacion=.03), **k})
def vidrio(c='#ffffff', **k): return mat(c, **{**dict(rug=.02, vidrio=1, variacion=0, ior=1.48), **k})
def luz(c, f=4): return mat(c, rug=.5, luz=f, variacion=0)


# ---------- formas ----------
def _obj(nombre, verts, caras, m, suave=True):
    me = bpy.data.meshes.new(nombre); me.from_pydata(verts, [], caras); me.update()
    o = bpy.data.objects.new(nombre, me); bpy.context.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    if m: me.materials.append(m)
    if suave:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.update()
        w = o.modifiers.new('n', 'WEIGHTED_NORMAL'); w.weight = 100; w.keep_sharp = True
    return o


def redondear(pts, r, n=14):
    """Polígono (antihorario) con esquinas redondeadas → [(punto, normal)]."""
    out = []; N = len(pts)
    rs = r if isinstance(r, (list, tuple)) else [r] * N
    for i in range(N):
        a, b, c = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % N]); r = rs[i]
        u, v = (a - b).normalized(), (c - b).normalized()
        ang = math.acos(max(-1, min(1, u.dot(v)))); t = r / math.tan(ang / 2)
        bis = (u + v).normalized(); cen = b + bis * (r / math.sin(ang / 2))
        conv = (b - a).cross(c - b) > 0; s = 1 if conv else -1
        p0, p1 = b + u * t - cen, b + v * t - cen
        a0 = math.atan2(p0.y, p0.x); d = math.atan2(p1.y, p1.x) - a0
        while d > math.pi: d -= 2 * math.pi
        while d < -math.pi: d += 2 * math.pi
        for k in range(n + 1):
            q = a0 + d * k / n; dirv = Vector((math.cos(q), math.sin(q)))
            out.append((cen + dirv * r, dirv * s))
    return out


def rect(w, h, r, n=14, cx=0, cy=0):
    x, y = w / 2, h / 2
    return redondear([(cx - x, cy - y), (cx + x, cy - y), (cx + x, cy + y), (cx - x, cy + y)], r, n)


def prisma(cont, alto, bisel, m, z=0, abajo=None, seg=10, panza=0):
    """Sólido con el contorno dado y cantos redondos. panza>0 infla la tapa (acabado globo)."""
    abajo = bisel if abajo is None else abajo
    anillos = []
    for k in range(seg + 1):
        t = math.pi / 2 * k / seg; anillos.append((abajo * (1 - math.sin(t)), z + abajo * (1 - math.cos(t))))
    for k in range(seg + 1):
        t = math.pi / 2 * k / seg; anillos.append((bisel * (1 - math.cos(t)), z + alto - bisel * (1 - math.sin(t))))
    V, F = [], []; N = len(cont)
    for ins, zz in anillos: V += [((p - n * ins).x, (p - n * ins).y, zz) for p, n in cont]
    R = len(anillos)
    if panza:  # tapa abombada: anillos hacia el centro
        c = sum((p for p, _ in cont), Vector((0, 0))) / N
        for j in range(1, 13):
            f = j / 13
            V += [(*(((p - n * bisel) - c) * (1 - f) + c), z + alto + panza * math.sin(f * math.pi / 2)) for p, n in cont]
        R += 12
    for a in range(R - 1):
        for i in range(N):
            j = (i + 1) % N; F.append((a * N + i, a * N + j, (a + 1) * N + j, (a + 1) * N + i))
    F.append(tuple(range(N - 1, -1, -1))); F.append(tuple((R - 1) * N + i for i in range(N)))
    return _obj('prisma', V, F, m)


def torno(perfil, m, seg=128, estrias=0, prof=0, zona=None):
    """Sólido de revolución: perfil [(radio, z)]. estrias = moleteado entre zona=(z0,z1)."""
    V, F = [], []
    for r, z in perfil:
        for i in range(seg):
            a = 2 * math.pi * i / seg; rr = r
            if estrias and r > .01 and (not zona or zona[0] <= z <= zona[1]):
                rr = r - prof * (.5 + .5 * math.cos(a * estrias)) ** 2
            V.append((rr * math.cos(a), rr * math.sin(a), z))
    for k in range(len(perfil) - 1):
        for i in range(seg):
            j = (i + 1) % seg; F.append((k * seg + i, k * seg + j, (k + 1) * seg + j, (k + 1) * seg + i))
    F.append(tuple(range(seg - 1, -1, -1))); F.append(tuple((len(perfil) - 1) * seg + i for i in range(seg)))
    return _obj('torno', V, F, m)


def arco(r0, z0, rad, a0, a1, n=8):
    """Puntos de un filete para perfiles de torno (ángulos en grados)."""
    return [(r0 + rad * math.cos(math.radians(a0 + (a1 - a0) * k / n)), z0 + rad * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]


def tubo(pts, radio, m, cerrado=False, seg=12, suave=True):
    c = bpy.data.curves.new('t', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = radio; c.bevel_resolution = seg; c.resolution_u = 24; c.use_fill_caps = True
    s = c.splines.new('NURBS' if suave else 'POLY'); s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    s.use_cyclic_u = cerrado
    if suave: s.order_u = 4; s.use_endpoint_u = not cerrado
    o = bpy.data.objects.new('tubo', c); bpy.context.collection.objects.link(o); c.materials.append(m); return o


def esfera(r, m, pos=(0, 0, 0), esc=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=r, location=pos)
    o = bpy.context.object; o.scale = esc; bpy.ops.object.shade_smooth(); o.data.materials.append(m); return o


def aro(R, r, m, pos=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=128, minor_segments=24, location=pos)
    o = bpy.context.object; bpy.ops.object.shade_smooth(); o.data.materials.append(m); return o


def calco(img, caja, lienzo, z, esc=.01, centro=True, **k):
    """Pega un recorte de una imagen (px del lienzo) como calcomanía en su sitio, a la altura z."""
    x0, y0, x1, y1 = caja; W, H = lienzo
    X = lambda x: (x - W / 2) * esc; Y = lambda y: (H / 2 - y) * esc
    me = bpy.data.meshes.new('calco'); me.from_pydata([(X(x0), Y(y1), z), (X(x1), Y(y1), z), (X(x1), Y(y0), z), (X(x0), Y(y0), z)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new().data
    for i, (x, y) in enumerate([(x0, y1), (x1, y1), (x1, y0), (x0, y0)]): uv[i].uv = (x / W, 1 - y / H)
    o = bpy.data.objects.new('calco', me); bpy.context.collection.objects.link(o)
    me.materials.append(mat('#ffffff', **{**dict(rug=.4, variacion=0, img=img, alfa=True), **k})); return o


def derretir(o, voxel=.05, vueltas=25, factor=.5):
    """Funde aristas: deja la forma inflada y suave, como gomita o globo."""
    n = o.modifiers.get('n')
    if n: o.modifiers.remove(n)
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.use_smooth_shade = True
    s = o.modifiers.new('s', 'SMOOTH'); s.iterations = vueltas; s.factor = factor; return o


def restar(o, cortes, bisel=0):
    for c in cortes:
        b = o.modifiers.new('b', 'BOOLEAN'); b.object = c; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'
        c.hide_render = True; c.display_type = 'WIRE'
    if bisel:
        v = o.modifiers.new('v', 'BEVEL'); v.width = bisel; v.segments = 4; v.limit_method = 'ANGLE'; v.angle_limit = math.radians(50)
    w = o.modifiers.get('n')
    if w:
        with bpy.context.temp_override(object=o, active_object=o): bpy.ops.object.modifier_move_to_index(modifier='n', index=len(o.modifiers) - 1)
    return o


def grupo(objs, pos=(0, 0, 0), rot=(0, 0, 0), esc=1):
    g = bpy.data.objects.new('grupo', None); bpy.context.collection.objects.link(g)
    for o in objs:
        if o.parent is None: o.parent = g
    g.location = pos; g.rotation_euler = [math.radians(a) for a in rot]; g.scale = (esc,) * 3; return g


def asentar(g, z=0):
    """Baja (o sube) el grupo hasta que su punto más bajo toque el piso."""
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); lo = 1e9
    def rec(o):
        nonlocal lo
        if o.type in ('MESH', 'CURVE') and not o.hide_render:
            e = o.evaluated_get(dg); me = e.to_mesh(); M = o.matrix_world
            for v in me.vertices: lo = min(lo, (M @ v.co).z)
            e.to_mesh_clear()
        for c in o.children: rec(c)
    rec(g); g.location.z += z - lo; return g


# ---------- estudio ----------
def softbox(pos, mira, tam, fuerza, color='#ffffff', disp=180):
    l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = tam; l.energy = fuerza; l.color = lin(color)[:3]; l.spread = math.radians(disp)
    o = bpy.data.objects.new('l', l); bpy.context.collection.objects.link(o); o.location = pos
    o.rotation_euler = (Vector(mira) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; return o


def fondo(color, rug=.6, sube=26, profundo=20):
    """Ciclorama: piso que se curva y sube sin esquina."""
    R = 9; pr = [(-60, 0), (profundo - R, 0)] + [(profundo - R + R * math.sin(t), R - R * math.cos(t)) for t in [math.pi / 2 * k / 24 for k in range(1, 25)]] + [(profundo, sube + 40)]
    V, F = [], []
    for y, z in pr: V += [(-90, y, z), (90, y, z)]
    for k in range(len(pr) - 1): F.append((2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2))
    return _obj('fondo', V, F, mat(color, rug=rug, variacion=0))


def estudio(color, ambiente=.26, halo=1500, clave=2500, contra=1700, relleno=800, mira=(0, 0, 1)):
    """Luz de producto: clave grande arriba a la izquierda, contraluz en tira a la derecha, relleno suave."""
    softbox((-11, -5, 15), mira, (9, 9), clave, '#fff6ea')
    softbox((12, 7, 9), mira, (2.2, 12), contra)
    softbox((3, 13, 13), mira, (12, 3), contra * .7)
    softbox((6, -15, 7), mira, (10, 6), relleno)
    if halo:   # ilumina solo el fondo (light linking): el objeto no se tiñe ni refleja esta luz
        h = softbox((0, 2, 20), (1, 20, mira[2] + 3), (10, 8), halo, '#ffffff'); col = bpy.data.collections.new('solo_fondo')
        for o in bpy.data.objects:
            if o.name.startswith('fondo'): col.objects.link(o)
        h.light_linking.receiver_collection = col
    bg = bpy.context.scene.world.node_tree.nodes['Background']; c = lin(color); bg.inputs[0].default_value = tuple(.45 * x + .4 for x in c[:3]) + (1,); bg.inputs[1].default_value = ambiente


def camara(mira=(0, 0, 1), dist=26, azimut=0, elev=40, lente=70, f=0, foco=None, giro=0, dx=0, dy=0):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); bpy.context.scene.camera = o
    a, e = math.radians(azimut), math.radians(elev); m = Vector(mira)
    o.location = m + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    q = (m - o.location).to_track_quat('-Z', 'Y'); o.rotation_euler = (q.to_matrix() @ Matrix.Rotation(math.radians(giro), 3, 'Z')).to_euler()
    c.lens = lente; c.shift_x, c.shift_y = dx, dy; c.clip_end = 500
    if f: c.dof.use_dof = True; c.dof.aperture_fstop = f; c.dof.focus_distance = (Vector(foco) - o.location).length if foco else dist
    return o


def en_cuadro(g, u, v, dist, rot=(0, 0, 0), esc=None):
    """Pone un grupo en un punto de la foto: u,v de 0 a 1 (izq→der, arriba→abajo), a 'dist' de la cámara.
    rot es respecto a la cámara: (0,0,0) = lo que el objeto tiene arriba (su cara +Z) mira al lente."""
    s = bpy.context.scene; c = s.camera; bpy.context.view_layer.update(); w, h = s.render.resolution_x, s.render.resolution_y
    k = c.data.sensor_width / c.data.lens / max(w, h); x = ((u - .5) * w + c.data.shift_x * max(w, h)) * k * dist; y = ((.5 - v) * h + c.data.shift_y * max(w, h)) * k * dist
    R = c.matrix_world.to_3x3().normalized(); g.location = c.matrix_world.translation + R @ Vector((x, y, -dist))
    e = Matrix.Rotation(math.radians(rot[2]), 3, 'Z') @ Matrix.Rotation(math.radians(rot[1]), 3, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 3, 'X')
    g.rotation_euler = (R @ e).to_euler()
    if esc: g.scale = (esc,) * 3
    return g


def destello(punto, normal, tam=(5, 9), fuerza=1500, dist=14, corre=(0, 0, 0), color='#ffffff'):
    """Luz que se ve reflejada en una cara plana de metal o vidrio (la pone justo en el ángulo del reflejo). No ilumina lo demás."""
    bpy.context.view_layer.update(); p, n = Vector(punto), Vector(normal).normalized(); v = (bpy.context.scene.camera.matrix_world.translation - p).normalized()
    o = softbox(p + (2 * v.dot(n) * n - v) * dist + Vector(corre), p, tam, fuerza, color); o.visible_diffuse = False; return o


def tamano(w, h): r = bpy.context.scene.render; r.resolution_x, r.resolution_y = w, h


def sacar(ruta, w=1080, h=1350, muestras=160, look='None', expo=0, vista='Standard', solo=False):
    """Render final. solo=True: objeto recortado con fondo transparente."""
    s = bpy.context.scene; r = s.render; c = s.cycles
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    c.samples = muestras; c.use_adaptive_sampling = True; c.adaptive_threshold = .015
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    c.max_bounces = 12; c.transmission_bounces = 10; c.glossy_bounces = 6; c.diffuse_bounces = 4; c.sample_clamp_indirect = 8; c.caustics_refractive = True
    s.view_settings.view_transform = vista; s.view_settings.look = look; s.view_settings.exposure = expo
    r.film_transparent = solo
    if solo:
        for o in bpy.data.objects:
            if o.name.startswith('fondo'): o.visible_camera = False
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA' if solo else 'RGB'; r.image_settings.color_depth = '8'
    r.filepath = os.path.abspath(ruta); bpy.ops.render.render(write_still=True); return r.filepath
