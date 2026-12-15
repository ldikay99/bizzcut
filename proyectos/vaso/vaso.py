"""Un vaso con agua en una mesa, a las cinco de la tarde. No vende nada.
.venv/bin/python vaso.py salida.png [escala muestras]"""
import sys, os, time, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.environ.get('KIT3D') or os.path.expanduser('~/Documentos/bizzcut/kit/estilos/objeto-render'))
from r3d import *
import numpy as np, rayos
SOL, COLOR_SOL = 13, (1, .72, .45)
AQUI_ = os.path.dirname(os.path.abspath(__file__))


def madera(semilla):
    m = bpy.data.materials.new('madera'); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; N = nt.nodes.new; L = nt.links.new
    co = N('ShaderNodeTexCoord')
    def ruido(esc, escala, det, dist=0, rug=.6):
        mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = esc; mp.inputs['Location'].default_value = (semilla * 7.3, semilla * 3.1, semilla)
        n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = escala; n.inputs['Detail'].default_value = det; n.inputs['Distortion'].default_value = dist; n.inputs['Roughness'].default_value = rug
        L(co.outputs['Object'], mp.inputs[0]); L(mp.outputs[0], n.inputs['Vector']); return n.outputs[0]
    veta, fibra, tono = ruido((.07, 1, 1), 1.5, 5, 1.1), ruido((.02, 1, 1), 26, 4), ruido((.1, .3, 1), .5, 2)
    # anillos: la veta ancha pasada por una onda
    w = N('ShaderNodeMath'); w.operation = 'MULTIPLY'; w.inputs[1].default_value = 21; L(veta, w.inputs[0])
    s = N('ShaderNodeMath'); s.operation = 'SINE'; L(w.outputs[0], s.inputs[0])
    a = N('ShaderNodeMapRange'); a.inputs['From Min'].default_value = -1; L(s.outputs[0], a.inputs['Value'])
    mz = N('ShaderNodeMix'); mz.inputs[0].default_value = .7; L(a.outputs[0], mz.inputs[2]); L(fibra, mz.inputs[3])
    r = N('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = .18; e[0].color = lin('#4b2e1d'); e[1].position = .86; e[1].color = lin('#a5744c'); x = e.new(.5); x.color = lin('#7c5033'); L(mz.outputs[0], r.inputs[0])
    h = N('ShaderNodeHueSaturation'); v = N('ShaderNodeMapRange'); v.inputs['To Min'].default_value = .72; v.inputs['To Max'].default_value = 1.25; L(tono, v.inputs['Value']); L(v.outputs[0], h.inputs['Value']); L(r.outputs[0], h.inputs['Color']); L(h.outputs[0], p.inputs['Base Color'])
    g = N('ShaderNodeMapRange'); g.inputs['To Min'].default_value = .3; g.inputs['To Max'].default_value = .52; L(fibra, g.inputs['Value']); L(g.outputs[0], p.inputs['Roughness'])
    b = N('ShaderNodeBump'); b.inputs['Strength'].default_value = .22; b.inputs['Distance'].default_value = .02; L(mz.outputs[0], b.inputs['Height']); L(b.outputs[0], p.inputs['Normal'])
    m['base'] = h.name; return m


def poner_mancha(m, im):
    nt = m.node_tree; N = nt.nodes.new; L = nt.links.new; g = N('ShaderNodeNewGeometry'); mp = N('ShaderNodeMapping'); mp.vector_type = 'TEXTURE'
    mp.inputs['Location'].default_value = (rayos.X0, rayos.Y0, 0); mp.inputs['Scale'].default_value = (rayos.X1 - rayos.X0, rayos.Y1 - rayos.Y0, 1)
    t = N('ShaderNodeTexImage'); t.image = im; t.extension = 'CLIP'; t.interpolation = 'Cubic'; x = N('ShaderNodeVectorMath'); x.operation = 'MULTIPLY'; y = N('ShaderNodeVectorMath'); y.operation = 'MULTIPLY'; y.inputs[1].default_value = [SOL * c / math.pi for c in COLOR_SOL]
    L(g.outputs['Position'], mp.inputs[0]); L(mp.outputs[0], t.inputs[0]); L(t.outputs[0], x.inputs[0]); L(nt.nodes[m['base']].outputs[0], x.inputs[1]); L(x.outputs[0], y.inputs[0])
    p = nt.nodes['Principled BSDF']; L(y.outputs[0], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 1


def vaso():
    R0, R1, H, g, fondo_ = 1.62, 1.92, 5.6, .11, .62     # base, boca, alto, grueso del vidrio, culo grueso
    rad = lambda z: R0 + (R1 - R0) * z / H
    V = vidrio('#fbfffd', ior=1.52, rug=0)
    per = [(.004, .07), (R0 - .45, .05)] + arco(R0 - .2, .2, .2, -90, 0, 10) + [(rad(z), z) for z in [H * k / 24 for k in range(2, 24)]]
    per += [(R1 - g / 2 + g / 2 * math.cos(t), H + g / 2 * math.sin(t)) for t in [math.pi * k / 12 for k in range(13)]]
    per += [(rad(z) - g, z) for z in [H - (H - fondo_ - .35) * k / 24 for k in range(1, 25)]] + [(rad(fondo_) - g - .35 + .35 * math.cos(t), fondo_ + .35 - .35 * math.sin(t)) for t in [math.pi / 2 * k / 10 for k in range(1, 11)]] + [(.004, fondo_)]
    O = [torno(per, V, seg=320)]
    # agua: entra un pelo en el vidrio, con menisco en el borde
    A, s = 3.95, .02; ag = [(.004, fondo_ - s), (rad(fondo_) - g - .35, fondo_ - s)] + [(rad(fondo_) - g - .35 + (.35 + s) * math.sin(t), fondo_ + .35 - (.35 + s) * math.cos(t)) for t in [math.pi / 2 * k / 10 for k in range(1, 11)]]
    ag += [(rad(z) - g + s, z) for z in [fondo_ + .4 + (A - fondo_ - .4) * k / 20 for k in range(21)]]
    ag += [(rad(A) - g + s - .02 - d, A + .1 * math.exp(-d / .09)) for d in [0, .03, .06, .1, .15, .22, .32, .5]] + [(r, A) for r in (1.1, .8, .5, .25, .004)]
    o = torno(ag, vidrio('#f4fcff', ior=1.333, rug=0), seg=320)
    # alguien acaba de dejar el vaso: ondas muy leves en la superficie
    for v in o.data.vertices:
        d = math.hypot(v.co.x, v.co.y)
        if v.co.z > A - .01: v.co.z += .011 * math.cos(d * 9) * math.exp(-d * .5) + .006 * math.sin(v.co.x * 5 + 1) * math.cos(v.co.y * 4)
    return O + [o]


def escena():
    s = bpy.context.scene; tablas = []
    for k, (y, h) in enumerate([(-9.2, 5.6), (-3.5, 5.6), (2.2, 5.6), (7.9, 5.6)]):
        tablas.append(madera(k + 2)); t = prisma(rect(60, h, .05, 3), 1.2, .05, tablas[-1], z=-1.2, seg=4); t.location.y = y
    copa, agua = vaso()
    # pared al fondo, en penumbra
    p = _pared = prisma(rect(90, 50, .1, 2), .2, .01, mat('#b79a7c', rug=.9, grano=.15, grano_esc=6)); p.rotation_euler.x = math.radians(90); p.location = (0, 30, 10); p.visible_shadow = False
    # el sol de las cinco: bajo, cálido, por la ventana de la izquierda
    l = bpy.data.lights.new('sol', 'SUN'); l.energy = SOL; l.angle = math.radians(.6); l.color = COLOR_SOL
    o = bpy.data.objects.new('sol', l); bpy.context.collection.objects.link(o)
    az, el = math.radians(117), math.radians(31); d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el))); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    # la ventana: marco y travesaños que cortan la luz
    q = d.to_track_quat('Z', 'Y'); marco = mat('#101010', rug=.9)
    def liston(x, y, w, h):
        b = prisma(rect(w, h, .02, 2), .2, .01, marco); b.rotation_euler = q.to_euler(); b.location = d * 45 + q @ Vector((x, y, 0)); b.visible_camera = False; b.visible_glossy = False; b.visible_transmission = False
    liston(-34, 0, 52, 60); liston(34, 0, 50, 60); liston(0, 28, 20, 46); liston(0, -27, 20, 44); liston(3.7, 0, .7, 12); liston(0, -2.9, 20, .5)
    f = os.path.join(AQUI_, 'mancha.npy')
    tapa = lambda u, v: abs(u - 3.7) < .35 or abs(v + 2.9) < .25 or not (-8 < u < 9 and -5 < v < 5)
    T = np.load(f) if os.path.exists(f) and '--rayos' not in sys.argv else rayos.mancha(copa, agua, d, q, l.angle / 2, tapa, f, n=int(float(os.environ.get('RAYOS', 1)) * 1e6))
    im = rayos.como_imagen(T); [poner_mancha(m, im) for m in tablas]
    # cielo: relleno azul y suave desde la misma ventana, y el cuarto casi oscuro
    cielo = softbox((-17, 10, 9), (0, 0, 2), (9, 11), 1500, '#a9c4ff'); solo = bpy.data.collections.new('sombra_cielo'); [solo.objects.link(o) for o in (copa, agua)]; cielo.light_linking.blocker_collection = solo; bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#6d5a50'); bg.inputs[1].default_value = .3
    camara((.7, -1.5, 1.5), dist=28, azimut=-4, elev=19, lente=78, f=.9, foco=(0, -1.2, 2.6))


if __name__ == '__main__':
    sal = sys.argv[1]; e, m = float((sys.argv[2:3] or [.35])[0]), int((sys.argv[3:4] or [200])[0]); t = time.time()
    s = nueva(); escena(); c = s.cycles
    import r3d
    _r = bpy.ops.render.render
    def ajustes(*_): c.sample_clamp_indirect = 4; c.blur_glossy = 0; c.max_bounces = 24; c.transmission_bounces = 24; c.caustics_reflective = c.caustics_refractive = False; c.adaptive_threshold = .01
    bpy.app.handlers.render_init.append(ajustes); ajustes()
    sacar(sal, round(1080 * e), round(1350 * e), m, vista='AgX', look='AgX - Medium High Contrast', expo=.3); print('vaso', round(time.time() - t), 's', c.sample_clamp_indirect, c.use_guiding, flush=True); os._exit(0)   # Blender se cuelga al cerrar
