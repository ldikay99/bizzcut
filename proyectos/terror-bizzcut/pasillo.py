"""Pasillo de noche con luz real.  blender -b -P pasillo.py -- salida.png toma(1|2|3) escala% muestras"""
import bpy, sys, math, random
from mathutils import Vector, noise
out, toma, esc, mu = (sys.argv[sys.argv.index('--') + 1:] + ['3', '40', '48'])[:4]; toma, esc, mu = int(toma), int(esc), int(mu)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = S.collection; random.seed(4)
L, AN, AL = 7.2, .78, 2.75          # largo, medio ancho y alto del pasillo
PW, PH = .43, 2.06                  # medio vano y alto de la puerta del fondo

def mat(n, col, ru=.6, f=None, met=0):
    m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = ru; b.inputs['Metallic'].default_value = met
    if f: f(t, b, lambda k, **v: nodo(t, k, v), t.links.new)
    return m
def nodo(t, k, v):
    n = t.nodes.new('ShaderNode' + k)
    for a, x in v.items():
        if a in n.inputs: n.inputs[a].default_value = x
        else: setattr(n, a, x)
    return n
def rampa(N, ps):
    r = N('ValToRGB'); e = r.color_ramp.elements
    while len(e) < len(ps): e.new(.5)
    for q, (p, c) in zip(e, ps): q.position = p; q.color = (*c, 1) if len(c) == 3 else c
    return r
def papel(t, b, N, K):            # papel tapiz viejo: rayas, humedad que baja del techo y manchas
    g = N('NewGeometry'); s = N('SeparateXYZ'); K(g.outputs['Position'], s.inputs[0])
    w = N('Math', operation='SINE'); m = N('Math', operation='MULTIPLY'); m.inputs[1].default_value = 46; K(s.outputs['Y'], m.inputs[0]); K(m.outputs[0], w.inputs[0]); r = rampa(N, [(.35, (.145, .135, .088)), (.65, (.20, .185, .125))]); mr = N('MapRange'); mr.inputs[1].default_value = -1; K(w.outputs[0], mr.inputs[0]); K(mr.outputs[0], r.inputs[0])
    n = N('TexNoise', Scale=2.1, Detail=9, Roughness=.68); K(g.outputs['Position'], n.inputs['Vector']); al = N('MapRange'); al.inputs[1].default_value = 1.1; al.inputs[2].default_value = 2.8; al.inputs[4].default_value = .34; K(s.outputs['Z'], al.inputs[0]); ad = N('Math', operation='ADD'); K(n.outputs[0], ad.inputs[0]); K(al.outputs[0], ad.inputs[1])
    h = rampa(N, [(.46, (1, 1, 1)), (.60, (.55, .47, .36)), (.80, (.12, .09, .07))]); K(ad.outputs[0], h.inputs[0]); x = N('MixRGB', blend_type='MULTIPLY'); x.inputs[0].default_value = 1; K(r.outputs[0], x.inputs[1]); K(h.outputs[0], x.inputs[2]); K(x.outputs[0], b.inputs['Base Color'])
    n2 = N('TexNoise', Scale=14, Detail=6); K(g.outputs['Position'], n2.inputs['Vector']); bu = N('Bump', Strength=.35, Distance=.02); K(n2.outputs[0], bu.inputs['Height']); K(bu.outputs[0], b.inputs['Normal'])
def madera(c1, c2, sc, rmin=.28, rmax=.6):
    def f(t, b, N, K):
        o = N('TexCoord'); oi = N('ObjectInfo'); mp = N('Mapping'); mp.inputs['Scale'].default_value = sc; K(o.outputs['Object'], mp.inputs[0]); va = N('VectorMath', operation='ADD'); mm = N('VectorMath', operation='SCALE'); cx = N('CombineXYZ'); K(oi.outputs['Random'], cx.inputs[0]); K(oi.outputs['Random'], cx.inputs[1]); K(cx.outputs[0], mm.inputs[0]); mm.inputs['Scale'].default_value = 37; K(mp.outputs[0], va.inputs[0]); K(mm.outputs[0], va.inputs[1])
        n = N('TexNoise', Scale=1, Detail=8, Roughness=.65, Distortion=.6); K(va.outputs[0], n.inputs['Vector']); r = rampa(N, [(.3, c1), (.7, c2)]); K(n.outputs[0], r.inputs[0]); h = N('HueSaturation'); mv = N('MapRange'); mv.inputs[3].default_value = .55; mv.inputs[4].default_value = 1.25; K(oi.outputs['Random'], mv.inputs[0]); K(mv.outputs[0], h.inputs['Value']); K(r.outputs[0], h.inputs['Color']); K(h.outputs[0], b.inputs['Base Color'])
        q = N('MapRange'); q.inputs[3].default_value = rmin; q.inputs[4].default_value = rmax; K(n.outputs[0], q.inputs[0]); K(q.outputs[0], b.inputs['Roughness']); bu = N('Bump', Strength=.22, Distance=.01); K(n.outputs[0], bu.inputs['Height']); K(bu.outputs[0], b.inputs['Normal'])
    return f
def alfombra(t, b, N, K):
    g = N('NewGeometry'); s = N('SeparateXYZ'); K(g.outputs['Position'], s.inputs[0]); a = N('Math', operation='ABSOLUTE'); K(s.outputs['X'], a.inputs[0]); r = rampa(N, [(0, (.115, .010, .010)), (.335, (.115, .010, .010)), (.34, (.23, .15, .06)), (.365, (.23, .15, .06)), (.37, (.07, .006, .007))]); r.color_ramp.interpolation = 'CONSTANT'; K(a.outputs[0], r.inputs[0])
    n = N('TexNoise', Scale=5, Detail=9, Roughness=.75); K(g.outputs['Position'], n.inputs['Vector']); h = rampa(N, [(.35, (.4, .36, .33)), (.65, (1, 1, 1))]); K(n.outputs[0], h.inputs[0]); x = N('MixRGB', blend_type='MULTIPLY'); x.inputs[0].default_value = 1; K(r.outputs[0], x.inputs[1]); K(h.outputs[0], x.inputs[2]); K(x.outputs[0], b.inputs['Base Color'])
    f = N('TexNoise', Scale=420, Detail=2); K(g.outputs['Position'], f.inputs['Vector']); bu = N('Bump', Strength=.6, Distance=.006); K(f.outputs[0], bu.inputs['Height']); K(bu.outputs[0], b.inputs['Normal'])
TAP, TEC = mat('tapiz', (.2, .18, .12), .85, papel), mat('techo', (.20, .185, .16), .95)
PIS, ZOC, PUE = mat('piso', (.1, .05, .03), .4, madera((.035, .016, .008), (.12, .058, .028), (26, 1.6, 26))), mat('zocalo', (.1, .09, .07), .5, madera((.15, .135, .105), (.24, .215, .17), (9, 1.4, 5), .35, .7)), mat('puerta', (.1, .09, .07), .5, madera((.085, .05, .03), (.16, .10, .06), (16, 16, 1.3), .3, .6))
ALF, NEG, BRO = mat('alfombra', (.1, .01, .01), .95, alfombra), mat('negro', (.006, .006, .007), .9), mat('bronce', (.32, .19, .07), .35, met=1)
def emite(n, col, f): m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); e = nodo(t, 'Emission', {'Color': (*col, 1), 'Strength': f}); o = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(e.outputs[0], o.inputs[0]); return m
def caja(x0, x1, y0, y1, z0, z1, m, bis=.004, rot=None, pad=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object; o.scale = (x1 - x0, y1 - y0, z1 - z0); bpy.ops.object.transform_apply(location=False, rotation=False); o.data.materials.append(m)
    if bis: q = o.modifiers.new('b', 'BEVEL'); q.width = bis; q.segments = 2
    if rot: o.rotation_euler = rot
    return o
# casa
for s in (-1, 1): caja(*sorted((s * AN, s * (AN + .1))), -1.5, L, 0, AL, TAP, 0); caja(*sorted((s * (AN - .022), s * AN)), -1.5, L, 0, .17, ZOC); caja(*sorted((s * (AN - .03), s * AN)), -1.5, L, .92, .985, ZOC, .008); caja(*sorted((s * (AN - .012), s * AN)), -1.5, L, .17, .92, ZOC, 0); caja(*sorted((s * (AN - .05), s * AN)), -1.5, L, AL - .07, AL, ZOC, .012)
for s in (-1, 1):
    for k in range(16): y = -1.2 + k * .55; caja(*sorted((s * (AN - .024), s * AN)), y, y + .07, .17, .92, ZOC, .004)   # tablero del zócalo
caja(-AN - .1, AN + .1, -1.5, L + 4, AL, AL + .1, TEC, 0); x = -AN
while x < AN:
    y = -1.5 - random.random() * 1.5
    while y < L + 4: l = random.uniform(1.1, 2.2); caja(x + .0012, x + .1088, y + .001, y + l - .001, -.03, random.uniform(-.0015, .001), PIS, .002); y += l
    x += .11
caja(-.40, .40, -1.5, L - .55, 0, .009, ALF, .003)
# pared del fondo con su vano, marco y cuarto detrás
caja(-AN, -PW, L, L + .12, 0, AL, TAP, 0); caja(PW, AN, L, L + .12, 0, AL, TAP, 0); caja(-PW, PW, L, L + .12, PH, AL, TAP, 0)
caja(-PW - .095, -PW, L - .03, L + .14, 0, PH + .095, ZOC, .008); caja(PW, PW + .095, L - .03, L + .14, 0, PH + .095, ZOC, .008); caja(-PW, PW, L - .03, L + .14, PH, PH + .095, ZOC, .008)
caja(-2.2, 2.2, L + 3.4, L + 3.5, 0, AL, TEC, 0); caja(-2.3, -2.2, L + .1, L + 3.5, 0, AL, TEC, 0); caja(2.2, 2.3, L + .1, L + 3.5, 0, AL, TEC, 0)
VEN = emite('luna', (.30, .52, 1.0), {1: .10, 2: .13, 3: .17}[toma]); caja(-.62, .62, L + 3.36, L + 3.38, .75, 2.45, VEN, 0)
for x in (-.62, 0, .62): caja(x - .03, x + .03, L + 3.30, L + 3.36, .72, 2.48, NEG, 0)
for z in (.75, 1.6, 2.45): caja(-.65, .65, L + 3.30, L + 3.36, z - .025, z + .025, NEG, 0)
TEL = mat('visillo', (.30, .31, .33), .9)
t_ = TEL.node_tree; tr = t_.nodes.new('ShaderNodeBsdfTranslucent'); tr.inputs[0].default_value = (.55, .58, .62, 1); mx = t_.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = .6; t_.links.new(t_.nodes['Principled BSDF'].outputs[0], mx.inputs[1]); t_.links.new(tr.outputs[0], mx.inputs[2]); t_.links.new(mx.outputs[0], t_.nodes['Material Output'].inputs[0])
for s in (-1, 1):
    me = bpy.data.meshes.new('v'); nx, nz = 60, 12; V = []
    for j in range(nz + 1):
        z = 2.52 - 1.95 * j / nz
        for i in range(nx + 1): a = i / nx; V.append((s * (.70 - a * (.40 + .05 * math.sin(j * .5))), L + 3.18 + .028 * math.sin(a * 38 + j * .12) + .012 * math.sin(a * 17), z))
    me.from_pydata(V, [], [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(nz) for i in range(nx)]); o = bpy.data.objects.new('v', me); C.objects.link(o); me.materials.append(TEL); [setattr(p, 'use_smooth', True) for p in me.polygons]
# puertas laterales
def puerta(s, y, ab=0):
    for a, b in ((y - .09, y), (y + .8, y + .89)): caja(*sorted((s * (AN - .04), s * AN)), a, b, 0, PH + .09, ZOC, .008)
    caja(*sorted((s * (AN - .04), s * AN)), y, y + .8, PH, PH + .09, ZOC, .008); caja(*sorted((s * (AN - .006), s * (AN + .05))), y, y + .8, 0, PH, NEG, 0)
    O = bpy.data.objects.new('g', None); C.objects.link(O); O.location = (s * (AN - .02), y, 0)
    P = [caja(*sorted((s * (AN - .036), s * (AN - .004))), y + .004, y + .796, .01, PH - .005, PUE, .005)]
    for a, b in ((.22, .88), (1.02, 1.88)):
        for c in (.1, .44): P.append(caja(*sorted((s * (AN - .046), s * (AN - .03))), y + c, y + c + .27, a, b, PUE, .012))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.03, location=(s * (AN - .085), y + .73, 1.0)); P.append(bpy.context.object); P[-1].data.materials.append(BRO); bpy.ops.object.shade_smooth()
    bpy.context.view_layer.update()
    for p in P: p.parent = O; p.matrix_parent_inverse = O.matrix_world.inverted()
    O.rotation_euler[2] = s * ab
puerta(-1, 3.75); puerta(1, 1.75, {1: 0, 2: .20, 3: .50}[toma])
# cuadros torcidos, sin retrato: solo vidrio oscuro
VID = mat('vidrio', (.012, .011, .010), .08)
for s, y, z, a, b, g in ((-1, 1.75, 1.66, .34, .46, .05), (-1, 2.62, 1.60, .24, .32, -.09), (1, 3.35, 1.64, .30, .40, -.04), (1, 4.2, 1.62, .34, .44, .13), (-1, 5.7, 1.62, .30, .40, .03)):
    for o in (caja(*sorted((s * (AN - .03), s * AN)), y - a / 2, y + a / 2, z - b / 2, z + b / 2, PUE, .007), caja(*sorted((s * (AN - .033), s * (AN - .01))), y - a / 2 + .035, y + a / 2 - .035, z - b / 2 + .035, z + b / 2 - .035, VID, 0)): o.rotation_euler[0] = g
# aplique de pared
fu = {1: 26, 2: 9, 3: 4.2}[toma]; LY = 2.95; caja(-AN, -AN + .02, LY - .045, LY + .045, 1.62, 1.80, BRO, .008); caja(-AN + .01, -AN + .13, LY - .011, LY + .011, 1.66, 1.682, BRO, .003)
bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=.085, radius2=.05, depth=.15, end_fill_type='NOTHING', location=(-AN + .13, LY, 1.80)); p = bpy.context.object; p.data.materials.append(emite('pantalla', (1, .46, .15), fu * .16)); bpy.ops.object.shade_smooth()
d = bpy.data.lights.new('b', 'POINT'); d.energy = fu; d.color = (1, .52, .22); d.shadow_soft_size = .05; o = bpy.data.objects.new('b', d); o.location = (-AN + .21, LY, 1.80); C.objects.link(o)
# quien respira: no cabe en la puerta
if toma == 3:
    PIEL = mat('piel', (.52, .45, .40), .45); TRA = mat('trapo', (.010, .010, .012), .95); Y = L + .20
    def cuerpo(n, H, vox, m, des=0):
        me = bpy.data.meshes.new(n); V, F = [], []
        for pts in H:
            for (a, ra), (b, rb) in zip(pts, pts[1:]):
                a, b = Vector(a), Vector(b); q = max(2, int((b - a).length / (min(ra, rb) * .35)))
                for k in range(q + 1):
                    t = k / q; c = a.lerp(b, t); r = ra + (rb - ra) * t; i0 = len(V)
                    for i in range(7):
                        for j in range(12): u, v = math.pi * i / 6, math.tau * j / 12; V.append(c + Vector((r * math.sin(u) * math.cos(v), r * .82 * math.sin(u) * math.sin(v), r * math.cos(u))))
                    F += [(i0 + i * 12 + j, i0 + i * 12 + (j + 1) % 12, i0 + (i + 1) * 12 + (j + 1) % 12, i0 + (i + 1) * 12 + j) for i in range(6) for j in range(12)]
        me.from_pydata(V, [], F); o = bpy.data.objects.new(n, me); C.objects.link(o); r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = vox; r.use_smooth_shade = True; z = o.modifiers.new('s', 'SMOOTH'); z.iterations = 5; me.materials.append(m)
        if des: tx = bpy.data.textures.new('t', 'CLOUDS'); tx.noise_scale = .09; dd = o.modifiers.new('d', 'DISPLACE'); dd.texture = tx; dd.strength = des
        return o
    # detrás de la puerta entreabierta: dedos en el canto, cabeza ladeada demasiado arriba y pelo que cuelga
    ang = .50; D = Vector((AN - .02, 1.75, 0)); u = Vector((-math.sin(ang), math.cos(ang), 0)); n = Vector((-math.cos(ang), -math.sin(ang), 0)); BO = D + u * .796   # canto libre; n mira hacia el pasillo
    P = lambda a, b, z: BO + u * a + n * b + Vector((0, 0, z))
    UNA = mat('una', (.06, .045, .04), .3)
    for k, (z, l, dz) in enumerate([(1.385, .092, .022), (1.355, .120, .006), (1.324, .114, -.012), (1.294, .086, -.030)]):
        cuerpo(f'd{k}', [[(P(.034, -.05, z - .006), .0130), (P(.020, .012, z), .0125), (P(.004, .030, z + dz * .1), .0132), (P(-l * .30, .033, z + dz * .3), .0102), (P(-l * .52, .036, z + dz * .55), .0112), (P(-l * .80, .0275, z + dz * .8), .0088), (P(-l, .0225, z + dz), .0070)]], .0026, PIEL)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=P(-l + .001, .0290, z + dz)); q = bpy.context.object; q.scale = (.0105, .0020, .0056); q.rotation_euler = (0, dz * 3, ang + math.pi / 2); q.data.materials.append(UNA); bpy.ops.object.shade_smooth()
    Hc = P(.088, -.050, 1.865); eje = Vector((-.80, .10, .60)).normalized()      # hacia dónde apunta la coronilla
    cara = Vector((-.22, -1, -.05)); cara = (cara - eje * cara.dot(eje)).normalized(); lado = cara.cross(eje)
    Q = lambda x, f, z: Hc + lado * x + cara * f + eje * z
    cuerpo('cabeza', [[(Q(0, -.02, .06), .092), (Q(0, 0, -.02), .080), (Q(0, .022, -.095), .046)], [(Q(0, .066, .016), .016), (Q(0, .090, -.028), .013)], [(Q(-.052, .052, -.026), .024), (Q(.052, .052, -.026), .024)], [(Q(-.045, .066, .040), .018), (Q(.045, .066, .040), .018)], [(Q(0, -.03, -.06), .045), (P(.10, -.14, 1.66), .05)]], .0045, PIEL)
    for e in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.0205, location=Q(e * .033, .064, .010)); q = bpy.context.object; q.data.materials.append(NEG); bpy.ops.object.shade_smooth()
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.0125, location=Q(e * .033, .0745, .010)); q = bpy.context.object; q.data.materials.append(mat('ojo', (.70, .66, .60), .05)); bpy.ops.object.shade_smooth()
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.0042, location=Q(e * .033 - .002, .0845, .009)); q = bpy.context.object; q.data.materials.append(NEG)
    PEL = mat('pelo', (.006, .005, .005), .32); cu = bpy.data.curves.new('pelo', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .0013; cu.bevel_resolution = 1
    OJ = min((Q(e * .033, .0745, .010) for e in (-1, 1)), key=lambda q: q.z)
    for k in range(3000):
        a, b = random.uniform(0, math.tau), random.random() ** .6 * 1.45; v = Vector((math.sin(b) * math.cos(a), math.sin(b) * math.sin(a), math.cos(b)))
        p0 = Q(v.x * .095, -.02 + v.y * .100, .058 + v.z * .096)
        if abs(p0.x - OJ.x - random.gauss(0, .003)) < .0125 and p0.z > OJ.z - .03 and v.y > -.3 and random.random() < .95: continue      # rendija: solo se ve un ojo
        fu_ = (lado * v.x + cara * v.y) * .035; la = random.uniform(.22, .44); sp = cu.splines.new('POLY'); sp.points.add(9); de = Vector((random.gauss(0, .010), random.gauss(0, .010), 0))
        for m in range(10):
            t = m / 9; q = p0 + fu_ * math.sin(min(1, t * 3) * 1.57) + de * t * 1.5 + Vector((math.sin(t * 5 + a) * .004, math.cos(t * 4 + a) * .004, -la * max(0, t - .04) ** 1.15)); sp.points[m].co = (*q, 1); sp.points[m].radius = 1 - t * .7
    o = bpy.data.objects.new('pelo', cu); C.objects.link(o); cu.materials.append(PEL)
# cámara olvidada: un poco baja y un poco torcida
c = bpy.data.cameras.new('c'); c.sensor_fit = 'VERTICAL'; c.angle_y = math.radians(50); co = bpy.data.objects.new('c', c); C.objects.link(co); co.location = (.10, -.55, 1.22); co.rotation_euler = (math.radians(89.2), math.radians(1.6), math.radians(.9)); S.camera = co
d = bpy.data.lights.new('r', 'AREA'); d.energy = 1.0; d.size = .5; d.color = (.55, .7, 1); o = bpy.data.objects.new('r', d); o.location = (.1, -.9, 1.9); o.rotation_euler = (math.radians(78), 0, 0); C.objects.link(o)
if toma == 3:
    for z, e in ((1.90, 2.2), (1.34, 1.1)): d = bpy.data.lights.new('k', 'SPOT'); d.energy = e; d.color = (.75, .85, 1); d.spot_size = math.radians(9); d.spot_blend = 1; d.shadow_soft_size = .08; o = bpy.data.objects.new('k', d); C.objects.link(o); o.location = (-.35, -.4, 1.45); o.rotation_euler = (Vector((.36, 2.48, z)) - o.location).to_track_quat('-Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0
S.render.engine = 'CYCLES'; y = S.cycles; y.device = 'CPU'; y.samples = mu; y.use_adaptive_sampling = True; y.adaptive_threshold = .03; y.max_bounces = 6; y.diffuse_bounces = 4; y.glossy_bounces = 3; y.use_denoising = True; y.sample_clamp_indirect = 3; y.caustics_reflective = y.caustics_refractive = False
try: y.denoiser = 'OPENIMAGEDENOISE'
except Exception as e: print('sin denoiser', e); y.use_denoising = False
S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = 1080, 1920, esc; S.view_settings.view_transform = 'Filmic'; S.view_settings.look = 'Medium High Contrast'; S.view_settings.exposure = 1.2
import os
if os.environ.get('ZONA'): S.render.use_border = S.render.use_crop_to_border = True; S.render.border_min_x, S.render.border_max_x, S.render.border_min_y, S.render.border_max_y = map(float, os.environ['ZONA'].split(','))
S.render.image_settings.color_depth = '16'; S.render.filepath = out; bpy.ops.render.render(write_still=True)
