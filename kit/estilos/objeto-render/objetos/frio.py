"""Frío: nieve acumulada, escarcha que entra desde los bordes, carámbanos y cubos de hielo."""
import random
from r3d import *


def nieve(): return mat('#f7fbff', rug=.75, sss=.7, sss_r=(.5, .75, 1), sss_esc=.35, grano=.6, grano_esc=22, variacion=0)
def hielo(c='#dff3ff', rug=.04): return mat(c, rug=rug, vidrio=1, ior=1.31, grano=.5, grano_esc=1.3, variacion=.03)


def monton(bolas, voxel=.07, vueltas=9):
    """Funde (centro, radio, aplastado) en una sola masa de nieve."""
    bm = bmesh.new()
    for p, r, a in bolas: bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=12, radius=r, matrix=Matrix.Translation(p) @ Matrix.Diagonal((1, 1, a, 1)))
    me = bpy.data.meshes.new('nieve'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('nieve', me); bpy.context.collection.objects.link(o); me.materials.append(nieve())
    derretir(o, voxel, vueltas)
    t = bpy.data.textures.new('n', 'CLOUDS'); t.noise_scale = .35; d = o.modifiers.new('d', 'DISPLACE'); d.texture = t; d.strength = .1; d.mid_level = .5; return o


def _borde(nt, medio, centro, ancho, fuerza):
    """0 en el centro, 1 en el borde de un rectángulo, roto con cristales."""
    N = nt.nodes.new; L = nt.links.new
    def M(op, a, b=None):
        n = N('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L(v, n.inputs[i])
        return n.outputs[0]
    co = N('ShaderNodeTexCoord').outputs['Object']; s = N('ShaderNodeSeparateXYZ'); L(co, s.inputs[0])
    dx = M('SUBTRACT', medio[0], M('ABSOLUTE', M('SUBTRACT', s.outputs[0], centro[0]))); dy = M('SUBTRACT', medio[1], M('ABSOLUTE', M('SUBTRACT', s.outputs[1], centro[1])))
    n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.1; n.inputs['Detail'].default_value = 9; n.inputs['Roughness'].default_value = .68; L(co, n.inputs['Vector'])
    v = N('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = 5; L(co, v.inputs['Vector'])
    d = M('DIVIDE', M('MINIMUM', dx, dy), ancho); e = M('ADD', M('SUBTRACT', 1, d), M('MULTIPLY', M('SUBTRACT', n.outputs[0], .5), 2.6)); e = M('SUBTRACT', e, M('MULTIPLY', v.outputs[0], .9))
    r = N('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs['From Min'].default_value = .15; r.inputs['From Max'].default_value = 1.15; r.inputs['To Max'].default_value = fuerza; L(e, r.inputs['Value']); return r.outputs[0]


def escarchar(o, medio, centro=(0, 0), ancho=.9, fuerza=.95):
    """Pinta escarcha sobre el material del objeto, desde los bordes hacia adentro."""
    m = o.data.materials[0].copy(); o.data.materials[0] = m; nt = m.node_tree; p = nt.nodes['Principled BSDF']; f = _borde(nt, medio, centro, ancho, fuerza)
    x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.inputs[6].default_value = p.inputs['Base Color'].default_value; x.inputs[7].default_value = lin('#e6f4ff'); nt.links.new(f, x.inputs[0]); nt.links.new(x.outputs[2], p.inputs['Base Color'])


def velo(w, h, cx, cy, z, ancho=.5, fuerza=.8):
    """Lámina de escarcha para poner sobre un vidrio: transparente en el centro."""
    me = bpy.data.meshes.new('velo'); x, y = w / 2, h / 2; me.from_pydata([(cx - x, cy - y, z), (cx + x, cy - y, z), (cx + x, cy + y, z), (cx - x, cy + y, z)], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new('velo', me); bpy.context.collection.objects.link(o); m = bpy.data.materials.new('velo'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = lin('#eef8ff'); p.inputs['Roughness'].default_value = .7; m.node_tree.links.new(_borde(m.node_tree, (x, y), (cx, cy), ancho, fuerza), p.inputs['Alpha']); me.materials.append(m); return o


def carambano(largo, r, rnd):
    f = rnd.uniform(0, 6); P = [(.01, .12), (r * .8, .1), (r, 0)] + [(max(r * (1 - k / 22) ** .8 * (1 + .13 * math.sin(k * 1.3 + f)), .012), -largo * k / 22) for k in range(1, 23)]
    return torno(P, hielo(rug=.03), seg=40)


def cubo(t, rnd):
    o = prisma(rect(t, t, t * .16, 8), t * .95, t * .13, hielo(), seg=6); n = esfera(t * .2, mat('#ffffff', rug=1, vidrio=0, alfa=False), (rnd.uniform(-.1, .1) * t, 0, t * .45), (1, 1, 1.3))
    n.hide_render = True; return grupo([o])


def helar_consola(g, rnd):
    """Escarcha, nieve y carámbanos sobre la consola ya colocada en su sitio."""
    cuerpo = next(o for o in g.children if o.name.startswith('prisma') and not o.hide_render); D = .95
    escarchar(cuerpo, (3.8, 5), ancho=.62); v = velo(6.5, 4.02, 0, 2, D + .004, .42, .85); v.parent = g
    B = []
    def fila(a, b, n, r0, r1, alto=.75):
        for k in range(n):
            t = k / (n - 1); p = Vector(a).lerp(Vector(b), t); onda_ = .55 + .45 * math.sin(t * 9 + r0 * 20); r = r0 + (r1 - r0) * onda_ * rnd.uniform(.7, 1)
            B.append((p + Vector((rnd.uniform(-.06, .06), rnd.uniform(-.06, .06), r * .25)), r, alto))
    fila((-3.2, 5.0, D), (-1.2, 5.0, D), 12, .14, .24); fila((-1.2, 5.0, D), (3.2, 4.98, D), 22, .2, .46); fila((3.78, 4.3, D), (3.78, -3.2, D), 30, .12, .34); fila((-3.8, 4.3, D), (-3.8, 1.2, D), 14, .08, .2); fila((-3.2, -4.98, D), (.6, -4.98, D), 18, .1, .3)
    for x, y, r in ((3.45, 4.65, .55), (-3.52, 4.78, .32), (-3.5, -4.7, .36)): B.append((Vector((x, y, D + .1)), r, .75))
    o = monton(B); o.parent = g
    for i in (1, 3): # copete sobre dos perillas
        x, y = (130 + i * 166 - 380) * .01, (500 - 618) * .01; c = monton([(Vector((x + rnd.uniform(-.14, .14), y + .1 + rnd.uniform(-.12, .12), D + .64)), rnd.uniform(.16, .27), .7) for _ in range(7)], .04, 5); c.parent = g
    bpy.context.view_layer.update(); W = g.matrix_world
    for a, b, n in (((-3.35, -4.96, .15), (3.4, -4.96, .15), 19), ((-3.78, -4.2, .15), (-3.78, 3.6, .15), 15)):
        for k in range(n):
            t = (k + rnd.uniform(.2, .8)) / n; c = carambano(rnd.choice((.35, .5, .8, 1.15)) * rnd.uniform(.8, 1.2), rnd.uniform(.07, .15), rnd); c.location = W @ Vector(a).lerp(Vector(b), t)
