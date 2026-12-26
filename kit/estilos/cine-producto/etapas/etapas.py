"""Formato «se construye solo por etapas», en Blender. No se corre a mano: lo llama cine.mjs con los datos ya calculados.
  python etapas.py <datos.json> fotos <carpeta> <t1,t2,…>     fotos sueltas t0.png, t1.png…
  python etapas.py <datos.json> video <carpeta>               f_00000.png… (salta los que ya estén: se puede cortar y seguir)
  python etapas.py <datos.json> mide <archivo>                segundos por fotograma, ya montada la escena
Usa el estudio de objeto-render (r3d.py): materiales, formas y luces son los mismos. Aquí solo está lo que se mueve."""
import json, math, os, platform, random, sys, time
AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = AQUI
while not os.path.exists(os.path.join(RAIZ, 'kit', 'herramientas', 'render.js')) and os.path.dirname(RAIZ) != RAIZ: RAIZ = os.path.dirname(RAIZ)   # también desde una versión guardada
sys.path.insert(0, os.path.join(RAIZ, 'kit', 'estilos', 'objeto-render'))
import bpy
from mathutils import Matrix, Vector
import r3d as R
D = json.load(open(sys.argv[1], encoding='utf-8')); C, K, FPS = D['pieza'], D['K'], D['fps']; ESC = C.get('escena', {}); lim = lambda x, a=0., b=1.: max(a, min(b, x))
suave = lambda x: (lambda q: q*q*q*(q*(6*q-15)+10))(lim(x)); sale = lambda x, n=3: 1-(1-lim(x))**n


def pchip(cl, t):
    """Pasa por todas las claves con velocidad continua y sin pasarse (la misma curva que motor/curvas.js)."""
    n = len(cl)
    if t <= cl[0][0]: return list(cl[0][1:])
    if t >= cl[-1][0]: return list(cl[-1][1:])
    i = next(k for k in range(n-1) if t <= cl[k+1][0]); h = cl[i+1][0]-cl[i][0]; s = (t-cl[i][0])/h; out = []
    for j in range(1, len(cl[0])):
        d = lambda k: (cl[k+1][j]-cl[k][j])/(cl[k+1][0]-cl[k][0])
        def m(k):
            if k in (0, n-1): return 0.
            p, q = d(k-1), d(k)
            if p*q <= 0: return 0.
            a, b = cl[k][0]-cl[k-1][0], cl[k+1][0]-cl[k][0]; return 3*(a+b)/((2*b+a)/p+(b+2*a)/q)
        s2, s3 = s*s, s*s*s; out.append((2*s3-3*s2+1)*cl[i][j]+(s3-2*s2+s)*h*m(i)+(3*s2-2*s3)*cl[i+1][j]+(s3-s2)*h*m(i+1))
    return out


# ---------- materiales: nombre → receta. pieza.json puede cambiarlos o añadir otros en "materiales" ----------
BASE = {
    'pan': dict(receta='mate', color='#cfa167', rug=.62, sss=.05, tostado='#8a4a1e', manchas=.5, relieve=.12, relieve_esc=9), 'carne': dict(receta='mate', color='#5a3222', rug=.5, capa=.2, capa_rug=.35, tostado='#2b150d', manchas=.9, relieve=1, relieve_esc=3.4),
    'blando': dict(receta='goma', color='#5fa53a'), 'madera': dict(receta='madera', color='#8a5a34'), 'metal': dict(receta='metal'), 'vidrio': dict(receta='vidrio'), 'plastico': dict(receta='plastico', color='#3b6fd4'),
    'piedra': dict(receta='mate', color='#a9a49a', rug=.85, grano=.5, grano_esc=9), 'ceramica': dict(receta='brillante', color='#f1ede4'), 'carton': dict(receta='mate', color='#b98a58', rug=.9, grano=.15, grano_esc=40),
    'tela': dict(receta='mate', color='#d8d2c6', rug=.95, terciopelo=.5, grano=.3, grano_esc=50), 'liquido': dict(receta='brillante', color='#3b1d0e'), 'luz': dict(receta='luz', color='#ffc074', fuerza=6)}


def madera(color, tabla=1.6):
    """Tablas con veta: para mesas, pisos y muebles."""
    m = bpy.data.materials.new('madera'); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links.new; N = nt.nodes.new; a = R.lin(color)
    co = N('ShaderNodeTexCoord'); br = N('ShaderNodeTexBrick'); br.offset = .37; I = br.inputs
    I['Scale'].default_value = 1; I['Brick Width'].default_value = 14; I['Row Height'].default_value = tabla; I['Mortar Size'].default_value = .012; I['Color1'].default_value = (.35, .35, .35, 1); I['Color2'].default_value = (1, 1, 1, 1); I['Mortar'].default_value = (0, 0, 0, 1)
    mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.35, 5, 1); no = N('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 1.6; no.inputs['Detail'].default_value = 8; no.inputs['Distortion'].default_value = .8
    ra = N('ShaderNodeValToRGB'); ra.color_ramp.elements[0].position = .32; ra.color_ramp.elements[1].position = .70; ra.color_ramp.elements[0].color = tuple(.42*x for x in a[:3])+(1,); ra.color_ramp.elements[1].color = tuple(min(1, 1.25*x) for x in a[:3])+(1,)
    mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = .55; ad = N('ShaderNodeVectorMath'); bu = N('ShaderNodeBump'); bu.inputs['Strength'].default_value = .25; bu.inputs['Distance'].default_value = .03
    L(co.outputs['Object'], br.inputs['Vector']); L(co.outputs['Object'], mp.inputs[0]); L(mp.outputs[0], ad.inputs[0]); L(br.outputs[0], ad.inputs[1]); L(ad.outputs[0], no.inputs['Vector']); L(no.outputs[0], ra.inputs[0]); L(ra.outputs[0], mx.inputs[6]); L(br.outputs[0], mx.inputs[7]); L(mx.outputs[2], p.inputs['Base Color']); L(no.outputs[0], bu.inputs['Height']); L(bu.outputs[0], p.inputs['Normal'])
    p.inputs['Roughness'].default_value = .42; return m


def natural(m, color, tostado, manchas=.5, relieve=.2, esc=8):
    """Para comida y materiales vivos: tostado por arriba, más claro por los lados, con manchas y relieve. De un solo color parecen plástico."""
    nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links.new; N = nt.nodes.new; co = N('ShaderNodeTexCoord'); ge = N('ShaderNodeNewGeometry'); xy = N('ShaderNodeSeparateXYZ'); L(ge.outputs['True Normal'], xy.inputs[0])
    def ruido(e, d): n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = e; n.inputs['Detail'].default_value = d; n.inputs['Roughness'].default_value = .62; L(co.outputs['Object'], n.inputs['Vector']); return n.outputs[0]
    def cuenta(op, a, b): q = N('ShaderNodeMath'); q.operation = op; [L(v, q.inputs[i]) if not isinstance(v, (int, float)) else setattr(q.inputs[i], 'default_value', v) for i, v in enumerate((a, b))]; return q.outputs[0]
    arriba = N('ShaderNodeMapRange'); arriba.interpolation_type = 'SMOOTHSTEP'; arriba.inputs['From Min'].default_value = -.15; arriba.inputs['From Max'].default_value = .85; L(xy.outputs[2], arriba.inputs['Value'])
    f = cuenta('ADD', arriba.outputs[0], cuenta('MULTIPLY', cuenta('SUBTRACT', ruido(1.7, 7), .5), manchas * 2.4)); ra = N('ShaderNodeValToRGB'); ra.color_ramp.elements[0].color = R.lin(color); ra.color_ramp.elements[1].color = R.lin(tostado); ra.color_ramp.elements[0].position = .12; ra.color_ramp.elements[1].position = .95
    L(f, ra.inputs[0]); L(ra.outputs[0], p.inputs['Base Color'])
    b = N('ShaderNodeBump'); b.inputs['Strength'].default_value = min(1, relieve); b.inputs['Distance'].default_value = .12; L(ruido(esc, 5), b.inputs['Height']); L(b.outputs[0], p.inputs['Normal']); return m


_hechos = {}
def material(n):
    if n in _hechos: return _hechos[n]
    d = {**BASE.get(n, {}), **C.get('materiales', {}).get(n, {})}
    if not d: raise SystemExit(f'No existe el material «{n}». Usa {", ".join(BASE)} o defínelo en "materiales" de pieza.json')
    r = d.pop('receta', 'mate'); d.pop('fisico', 0); c = d.pop('color', None); nat = {k: d.pop(k) for k in ('tostado', 'manchas', 'relieve', 'relieve_esc') if k in d}; F = dict(plastico=R.plastico, brillante=R.brillante, goma=R.goma, metal=R.metal, cromo=R.cromo, vidrio=R.vidrio, mate=R.mat)
    if d.get('img'): d['img'] = os.path.join(D['base'], d['img'])
    if r == 'madera': m = madera(c, d.get('tabla', 1.6))
    elif r == 'luz': m = R.luz(c, d.get('fuerza', 6)); m = m.copy()
    elif r in F: m = F[r](c, **d) if c else F[r](**d)
    else: raise SystemExit(f'Material «{n}»: la receta «{r}» no existe. Usa {", ".join(F)}, madera o luz')
    if nat: m = natural(m.copy(), c, nat.get('tostado', c), nat.get('manchas', .5), nat.get('relieve', .2), nat.get('relieve_esc', 8))
    _hechos[n] = m; return m


# ---------- formas. Todas nacen apoyadas en z=0, para apilarse y crecer desde la base ----------
def ondeada(radio, alto, ondas, amp, m, caida=0, lados=0, semilla=1):
    """Lámina con borde ondulado: lechuga, queso, tela, mantel. lados=4 la vuelve cuadrada; caida = cuánto se le doblan las puntas."""
    r = random.Random(semilla); f = [r.uniform(0, 6.28) for _ in range(4)]; V, F = [], []; N, A = 120, 14
    def p(i, a, s):
        q = 6.28319*i/N; k = a/A; b = radio
        if lados: u = (q % (6.28319/lados))-3.14159/lados; b = radio*min(1.0, math.cos(3.14159/lados)/math.cos(u)*1.0)+0*u
        b *= 1+.03*math.sin(3*q+f[0])+.02*math.sin(7*q+f[1]) if ondas else 1; z = amp*k**3*(math.sin(ondas*q+f[2])+.5*math.sin(ondas*1.7*q+f[3])) if ondas else 0
        if caida: z -= caida*max(0, (b*k-radio*.72)/(radio*.28))**2
        return (b*k*math.cos(q), b*k*math.sin(q), z+s*alto)
    for s in (0, 1):
        for a in range(A+1): V += [p(i, a, s) for i in range(N)]
    B = (A+1)*N
    for a in range(A):
        for i in range(N): j = (i+1) % N; F += [(a*N+i, (a+1)*N+i, (a+1)*N+j, a*N+j), (B+a*N+i, B+a*N+j, B+(a+1)*N+j, B+(a+1)*N+i)]
    for i in range(N): j = (i+1) % N; F.append((A*N+i, B+A*N+i, B+A*N+j, A*N+j))
    return R._obj('ondeada', V, F, m)


def forma(p, m):
    f, t = p.get('forma', 'caja'), p.get('tam', [2, 2, 1]); r, h = p.get('radio', 1.5), p.get('alto', .5); q = p.get('canto')
    if f == 'caja': c = min(q if q is not None else .06, .45*min(t)); return R.prisma(R.rect(t[0], t[1], max(c, .01), 6), t[2], c, m, seg=4), t[2]
    if f == 'cilindro':
        c = min(q if q is not None else .12, h*.49, r*.4); r2 = p.get('radio2', r); return R.torno([(r-c, 0)]+R.arco(r-c, c, c, -90, 0)[1:]+R.arco(r2-c, h-c, c, 0, 90)+([] if r2 > .02 else []), m, seg=96), h
    if f == 'domo': return R.torno([(r*.93, 0), (r, h*.14)]+[(r*math.cos(a)**.72, h*.14+h*.86*math.sin(a)) for a in [math.pi/2*k/28 for k in range(1, 28)]]+[(.01, h)], m, seg=128), h
    if f == 'torno': return R.torno([(max(.005, a), b) for a, b in p['perfil']], m), max(b for _, b in p['perfil'])
    if f == 'esfera': e = p.get('escala', [1, 1, 1]); o = R.esfera(r, m, (0, 0, 0), (1, 1, 1)); o.data.transform(Matrix.Translation((0, 0, r*e[2])) @ Matrix.Diagonal((*e, 1))); return o, 2*r*e[2]
    if f == 'lamina': return ondeada(r, h, p.get('ondas', 9), p.get('amplitud', .18), m, p.get('caida', 0), p.get('lados', 0), p.get('semilla', 1)), h
    if f == 'techo': x, y, z = t[0]/2, t[1]/2, t[2]; o = R._obj('techo', [(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, 0, z), (x, 0, z)], [(0, 3, 2, 1), (0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5)], m, suave=False); return o, z
    if f == 'tubo': return R.tubo(p['puntos'], r if 'radio' in p else .1, m, cerrado=p.get('cerrado', False)), max(q[2] for q in p['puntos'])
    if f == 'modelo':
        antes = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(D['base'], p['modelo'])); nue = [o for o in bpy.data.objects if o not in antes]; pa = p.get('partes')
        if pa:
            for o in nue:
                if o.type == 'MESH' and not any(o.name.startswith(x) for x in pa): bpy.data.objects.remove(o)
            nue = [o for o in bpy.data.objects if o not in antes]
        g = bpy.data.objects.new('modelo', None); bpy.context.collection.objects.link(g); e = p.get('escala', 1); e = e if isinstance(e, (int, float)) else e[0]
        for o in nue:
            if o.parent is None: o.parent = g
        bpy.context.view_layer.update(); zs = [(o.matrix_world @ Vector(c)).z for o in nue if o.type == 'MESH' for c in o.bound_box]
        if not zs: raise SystemExit(f'«{p["modelo"]}» no trae ninguna malla' + (f' que empiece por {pa}' if pa else ''))
        g.scale = (e,)*3; h = bpy.data.objects.new('raiz', None); bpy.context.collection.objects.link(h); g.parent = h; g.location.z = 0 if pa else -min(zs)*e; return h, max(zs)*e
    raise SystemExit(f'No existe la forma «{f}». Usa caja, cilindro, domo, torno, esfera, lamina, techo, tubo o modelo')


def hijos(o): return [o]+[h for c in o.children for h in hijos(c)]


# ---------- escena ----------
R.nueva(); esc = bpy.context.scene; pila = bpy.data.objects.new('pila', None); bpy.context.collection.objects.link(pila); COSAS = []; PTS = []; cima = 0.; caja = [[1e9]*3, [-1e9]*3]
for p in D['piezas']:
    m = material(p['material']); rp = p.get('repite') or {}; n = p['veces']; pos = p.get('pos') or [0, 0]; z = pos[2] if len(pos) > 2 else cima; rg = random.Random(rp.get('semilla', 3)); alto = 0
    for k in range(n):
        o, alto = forma({**p, 'semilla': p.get('semilla', 1)+k}, m); x, y, zz, g = pos[0], pos[1], z, list(p.get('giro', [0, 0, 0]))
        if n > 1:
            mo = rp.get('modo', 'fila')
            if mo == 'fila': q = rp.get('paso', [1, 0, 0]); x += q[0]*k; y += q[1]*k; zz += q[2]*k
            elif mo == 'circulo': a = 6.28319*k/n+rp.get('desde', 0); x += rp['radio']*math.cos(a); y += rp['radio']*math.sin(a); g[2] += math.degrees(a)
            elif mo == 'regado':        # repartidas al azar sobre un domo o un plano (semillas, granos, botones)
                a = k*2.39996+rg.uniform(-.3, .3); r = rp['radio']*math.sqrt((k+.5)/n)*rg.uniform(.92, 1.04); x += r*math.cos(a); y += r*math.sin(a); h = rp.get('domo', 0); u = lim(r/rp.get('radio_domo', rp['radio']*1.25)); zz += h*(max(0, 1-u**2.6))**.62-h if h else 0; g = [math.degrees(math.sin(a))*-u*.75, math.degrees(math.cos(a))*u*.75, rg.uniform(0, 360)]
            else: raise SystemExit(f'repite.modo «{mo}» no existe: fila, circulo o regado')
        o.parent = pila; o.rotation_mode = 'XYZ'; o.rotation_euler = [math.radians(a) for a in g]; o.location = (x, y, zz); t1 = p['t1']+(p['lapso']*k/(n-1) if n > 1 else 0); luz = None
        if p['entra'] == 'enciende':      # apagada parece un vidrio oscuro; cada una tiene su material, para encenderse sola
            q = m.copy(); o.data.materials[0] = q; q = q.node_tree.nodes['Principled BSDF'].inputs; luz = q['Emission Strength'].default_value or 5; q['Base Color'].default_value = (.025, .035, .05, 1); q['Roughness'].default_value = .12
        COSAS.append(dict(o=o, p=p, luz=luz, base=Vector((x, y, zz)), t1=t1, k=k)); bpy.context.view_layer.update()
        for h in hijos(o):
            if h.type == 'MESH': PTS += [(w.x, w.y) for w in (h.matrix_world @ v.co for v in list(h.data.vertices)[::max(1, len(h.data.vertices)//300)])]
            if h.type in ('MESH', 'CURVE'):
                for c in h.bound_box: w = h.matrix_world @ Vector(c); caja[0] = [min(a, b) for a, b in zip(caja[0], w)]; caja[1] = [max(a, b) for a, b in zip(caja[1], w)]
    if len(pos) < 3 and p.get('apila', True): cima += alto-p.get('hunde', 0)
AN, AL = max(caja[1][0]-caja[0][0], caja[1][1]-caja[0][1]), caja[1][2]; CX, CY = (caja[0][0]+caja[1][0])/2, (caja[0][1]+caja[1][1])/2

# suelo y fondo
if ESC.get('mesa', 'madera') != 'nada':
    me = ESC.get('mesa', 'madera'); rm = ESC.get('radio_mesa', max(AN, AL)*2.7); mm = madera(ESC.get('color_mesa', '#7a4a28'), AN*.32) if me == 'madera' else material(me); t = R.torno([(rm-.12, -.7), (rm, -.6)]+R.arco(rm-.12, -.12, .12, 0, 90), mm, seg=160); t.location = (CX, CY, -.001)
esc.world.cycles.sampling_method = 'MANUAL'; esc.world.cycles.sample_map_resolution = 128; w = esc.world.node_tree; bg = w.nodes['Background']; fo = R.lin(ESC.get('fondo', '#1b1411')); g = w.nodes.new('ShaderNodeTexCoord'); s = w.nodes.new('ShaderNodeSeparateXYZ'); r = w.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .0; r.color_ramp.elements[0].color = tuple(min(1, x*2.2+.004) for x in fo[:3])+(1,); r.color_ramp.elements[1].position = .55; r.color_ramp.elements[1].color = tuple(x*.35 for x in fo[:3])+(1,)
w.links.new(g.outputs['Generated'], s.inputs[0]); w.links.new(s.outputs[2], r.inputs[0]); w.links.new(r.outputs[0], bg.inputs[0])

# luz: la hora va cambiando durante la pieza.  color clave, fuerza, altura del sol, ambiente, relleno
HORAS = {'mañana': ('#ffe2bd', 1.0, 32, .9, .30), 'mediodia': ('#fff6ea', 1.25, 58, 1.2, .36), 'tarde': ('#ffb877', 1.05, 24, .7, .26), 'noche': ('#8fb0ff', .42, 48, .55, .16), 'estudio': ('#fff4e6', 1.1, 46, 1.0, .34)}
hs = ESC.get('horas', ['mañana', 'mediodia', 'tarde']); mal = [h for h in hs if h not in HORAS]
if mal: raise SystemExit(f'escena.horas: «{mal[0]}» no existe. Usa {", ".join(HORAS)}')
hs = hs if len(hs) > 1 else hs*2; LH = [(D['dur']*.92*i/(len(hs)-1), *R.lin(HORAS[h][0])[:3], *HORAS[h][1:]) for i, h in enumerate(hs)]
U = max(AN, AL*1.05); cen = Vector((CX, CY, AL*.45)); W = 95*U*U*ESC.get('luz', 1)
clave = R.softbox((0, 0, 9), cen, (U*1.1, U*1.1), W); rel = R.softbox((0, 0, 9), cen, (U*2.4, U*1.4), W*.2); con = R.softbox((0, 0, 9), cen, (U*.5, U*2.2), W*.3, ESC.get('contraluz', '#cfe0ff'))
def pon_luz(t, az):
    c = pchip([list(x) for x in LH], t); f = c[3]; el = math.radians(c[4]); a = math.radians(-125+75*t/D['dur']); dv = lambda a, e, d: cen+Vector((math.cos(a)*math.cos(e), math.sin(a)*math.cos(e), math.sin(e)))*d
    for o, a2, e2, k, d in ((clave, a, el, f, U*2.3), (rel, math.radians(az-90+50), .5, c[6], U*3), (con, math.radians(az-90+155), .62, .55*f+.25, U*2.6)): o.location = dv(a2, e2, d); o.rotation_euler = (cen-o.location).to_track_quat('-Z', 'Y').to_euler(); o.data.energy = W*k*(1 if o is clave else .8)
    clave.data.color = c[:3]; bg.inputs[1].default_value = c[5]
    for q in COSAS:
        if q['p']['entra'] == 'enciende':
            e = suave((t-q['t1']+.03)/.10); b = q['o'].data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Emission Strength']; b.default_value = q['luz']*e

# cámara: [segundo, azimut°, altura°, cercanía, a qué altura del objeto mira 0–1]. Empieza y termina en el mismo sitio
FIN, EN = D['dur'], K['cierre']; CAM = ESC.get('camara') or [[0, -34, 9, .88, .30], [EN*.45, 8, 19, .92, .42], [EN*.86, 40, 25, 1.0, .5], [EN+.55, -26, 11, 1.16, .5], [FIN, -34, 9, 1.12, .5]]
LENTE = 60; TV = 18/LENTE; ancho = lambda az: (lambda l: max(l)-min(l))([x*math.cos(math.radians(az))+y*math.sin(math.radians(az)) for x, y in PTS] or [0, AN]); DIST = max(max(ancho(k[1]) for k in CAM)*.5/(TV*.5625*.84), AL*.5/(TV*.31)); c = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(cam); esc.camera = cam; c.lens = LENTE; c.clip_end = 900; c.dof.use_dof = True; cam.rotation_mode = 'QUATERNION'; c.dof.aperture_fstop = ESC.get('desenfoque', 1)*LENTE/1000/(DIST*.022)
def pose_cam(t):
    az, el, ce, mi = pchip(CAM, t); d = DIST/ce if ce > .01 else DIST; d = DIST*ce; a, e = math.radians(az), math.radians(el); baja = d*TV*2*(70-165*suave((t-EN+.1)/.8))/1920; m = Vector((CX, CY, AL*mi+baja)); sac = 0
    for q in COSAS:
        if q['k'] == 0 and q['p']['entra'] == 'cae' and 0 < t-q['t1'] < .8: u = t-q['t1']; sac += q['p']['peso']*.010*U*math.exp(-u*12)*math.sin(u*48)
    pos = Vector((CX, CY, AL*mi))+Vector((math.sin(a)*math.cos(e), -math.cos(a)*math.cos(e), math.sin(e)))*d; pos.z = max(pos.z, .25*U*.4); m.z -= sac; pos.z -= sac*.6; return pos, (m-pos).to_track_quat('-Z', 'Y'), d-AN*.32, az

# ---------- movimiento: una clave por fotograma mientras algo se mueve ----------
def pieza_en(q, t):
    """→ visible, posición, escala"""
    p, b, t1 = q['p'], q['base'], q['t1']; e, u, bl = p['entra'], t-q['t1'], p['blando']; tam = Vector((1, 1, 1))
    if e == 'cae':
        z = p['caida_de']; ca = p['cae']
        if u < 0: k = lim(1+u/ca); return u > -ca, b+Vector((0, 0, z*(1-k*k))), tam
        h = 0
        if p['db'] and u < p['db']: s = u/p['db']; h = 4*p['hb']*s*(1-s)
        a = bl*math.exp(-7*u)*math.cos(19*u) if bl else 0; return True, b+Vector((0, 0, h)), Vector((1+a*.45, 1+a*.45, 1-a))
    if e == 'enciende': a = p['aparece_t']; k = sale((t-a)/.45); return t > a, b, Vector((1, 1, max(.001, k)))
    k = sale((u+p['cae'])/p['cae'], 3) if p['cae'] else 1; vis = u > -p['cae']
    if e == 'crece': return vis, b, Vector((1, 1, max(.001, k)))
    if e == 'sube': return vis, b-Vector((0, 0, (p.get('alto') or p.get('tam', [0, 0, 2])[2])*1.05*(1-k))), tam
    if e == 'desliza': d = p.get('desde', [U*2.4, 0, 0]); return vis, b+Vector(d)*(1-k), tam
    raise SystemExit(f'entra «{e}» no existe: cae, crece, sube, desliza o enciende')
def anima():
    N = int(math.ceil(FIN*FPS))+2; prev = {}
    for f in range(-1, N):
        t = f/FPS; esc.frame_set(f) if False else None
        for i, q in enumerate(COSAS):
            v, l, s = pieza_en(q, t); est = (v, tuple(round(x, 5) for x in l), tuple(round(x, 5) for x in s))
            if prev.get(i, (0,))[0] == est: prev[i] = (est, f, True); continue
            o = q['o']
            if i in prev and prev[i][2]: _clave(o, prev[i][0], prev[i][1])
            _clave(o, est, f); prev[i] = (est, f, False)
        a = 1-sum(q['p']['peso']*.030*math.exp(-9*u)*math.cos(26*u) for q in COSAS if q['k'] == 0 and q['p']['entra'] == 'cae' and q['p']['t1'] > .4 for u in [t-q['t1']] if 0 <= u < .9); pila.scale = (1, 1, a); pila.keyframe_insert('scale', frame=f)
        p, r, d, _ = pose_cam(t); cam.location = p; cam.rotation_quaternion = r; c.dof.focus_distance = max(.5, d); cam.keyframe_insert('location', frame=f); cam.keyframe_insert('rotation_quaternion', frame=f); c.keyframe_insert('dof.focus_distance', frame=f)
    for ac in bpy.data.actions:
        for fc in ac.fcurves:
            for k in fc.keyframe_points: k.interpolation = 'CONSTANT' if fc.data_path.startswith('hide') else 'LINEAR'
def _clave(o, est, f):
    v, l, s = est; o.location = l; o.scale = s; o.keyframe_insert('location', frame=f); o.keyframe_insert('scale', frame=f)
    for h in hijos(o): h.hide_render = not v; h.keyframe_insert('hide_render', frame=f)


# ---------- equipo: la tarjeta que haya; si no hay o falla, el procesador ----------
def equipo():
    """Mac con chip Apple: Metal (macOS 13 o más nuevo). NVIDIA: OptiX o CUDA. AMD: HIP. Intel: oneAPI. Mac con Intel: procesador, Cycles ya no usa su tarjeta."""
    quiero = os.environ.get('CICLOS', '').upper(); s = esc.cycles; s.device = 'CPU'
    if quiero == 'CPU': return 'procesador'
    orden = [quiero] if quiero else ((['METAL'] if platform.machine() == 'arm64' else []) if sys.platform == 'darwin' else ['OPTIX', 'CUDA', 'HIP', 'ONEAPI'])
    try: pr = bpy.context.preferences.addons['cycles'].preferences
    except KeyError: return 'procesador'
    for tipo in orden:
        try: pr.compute_device_type = tipo; pr.get_devices(); hay = [d for d in pr.devices if d.type == tipo]
        except Exception: continue
        if hay:
            for d in pr.devices: d.use = d.type == tipo
            s.device = 'GPU'; return f'{tipo} ({hay[0].name})'
    return 'procesador'


def prepara():
    r, s = esc.render, esc.cycles; r.resolution_x, r.resolution_y, r.resolution_percentage = D['W'], D['H'], 100; r.threads_mode = 'FIXED'; r.threads = D['hilos']; r.use_persistent_data = True; s.samples = D['muestras']; s.use_adaptive_sampling = True; s.adaptive_threshold = .03
    s.use_denoising = True; s.denoiser = 'OPENIMAGEDENOISE'; s.max_bounces = 7; s.diffuse_bounces = 3; s.glossy_bounces = 3; s.transmission_bounces = 6; s.sample_clamp_indirect = 5; s.caustics_reflective = s.caustics_refractive = False
    r.use_motion_blur = True; r.motion_blur_shutter = .5; 
    esc.view_settings.view_transform = 'Standard'   # como en objeto-render: AgX y Neutral vuelven durazno los naranjas y pálidos los amarillos
    esc.view_settings.exposure = ESC.get('exposicion', 0); r.image_settings.file_format = 'PNG'; r.image_settings.compression = 20; r.fps = FPS
    e = equipo(); print(f'Blender {bpy.app.version_string} · {e} · {D["W"]}×{D["H"]} · {D["muestras"]} muestras · {D["hilos"]} hilos', flush=True)
def _render():
    """Blender escribe decenas de líneas por fotograma: aquí se callan, salvo que falle."""
    sys.stdout.flush(); viejo = os.dup(1); nulo = os.open(os.devnull, os.O_WRONLY); os.dup2(nulo, 1)
    try: bpy.ops.render.render(write_still=True)
    finally: sys.stdout.flush(); os.dup2(viejo, 1); os.close(viejo); os.close(nulo)
def negro(ruta):
    """Parte de la imagen en negro absoluto. A veces la tarjeta deja caras enteras sin luz en un solo fotograma, y en el video se ve como un parpadeo."""
    import numpy as np
    from PIL import Image
    with Image.open(ruta) as im: return float((np.asarray(im.convert('RGB')).max(2) < 6).mean())
_antes = [None]
def foto(t, ruta):
    f = int(round(t*FPS)); esc.frame_set(f); pon_luz(f/FPS, pose_cam(f/FPS)[3]); tmp = ruta+'.parcial.png'; esc.render.filepath = tmp
    try: _render()
    except RuntimeError as x:
        if esc.cycles.device == 'CPU': raise
        print('  la tarjeta falló, sigo con el procesador:', str(x)[:120], flush=True); esc.cycles.device = 'CPU'; _render()
    k = negro(tmp)
    if esc.cycles.device == 'GPU' and k > (_antes[0] or 0)+.0015:      # más negro que el anterior: se comprueba con el procesador, y gana el que tenga menos
        otro = ruta+'.otro.png'; esc.render.filepath = otro; esc.cycles.device = 'CPU'; _render(); esc.cycles.device = 'GPU'; k2 = negro(otro)
        if k2 < k-.001: print(f'  {t:.2f} s: la tarjeta dejó una parte en negro; repetido con el procesador', flush=True); os.replace(otro, tmp); k = k2
        else: os.remove(otro)
    _antes[0] = k; os.replace(tmp, ruta)


anima(); prepara(); modo, sal = sys.argv[2], sys.argv[3]
if modo == 'fotos':
    os.makedirs(sal, exist_ok=True)
    for i, t in enumerate(sys.argv[4].split(',')): a = time.time(); foto(float(t), os.path.join(sal, f't{i}.png')); print(f'  {t} s · {time.time()-a:.1f} s', flush=True)
elif modo == 'mide':
    a = FIN*.5; foto(a, sal+'.png'); t0 = time.time(); foto(a+.1, sal+'.png'); foto(a+.2, sal+'.png'); open(sal+'.txt', 'w').write(f'{(time.time()-t0)/2:.2f}')
else:
    # si cambia la pieza, los fotogramas viejos no sirven: se apartan (nunca se mezclan dos versiones)
    import hashlib
    a, b, paso = D['tramo']; firma = hashlib.sha1(json.dumps([C.get(k) for k in ('escena', 'materiales', 'etapas', 'textos', 'tiempos')]+[D['piezas']], sort_keys=True).encode()+open(__file__, 'rb').read()).hexdigest(); ff = os.path.join(sal, 'firma.txt')
    if os.path.exists(ff) and open(ff).read() != firma: vi = sal+f'_viejo_{int(time.time())}'; os.replace(sal, vi); os.makedirs(sal); print('  la pieza cambió: fotogramas anteriores en', vi)
    open(ff, 'w').write(firma); fs = list(range(a, b, paso)); falta = [f for f in fs if not os.path.exists(os.path.join(sal, f'f_{f:05d}.png'))]; t0 = time.time()
    for i, f in enumerate(falta):
        foto(f/FPS, os.path.join(sal, f'f_{f:05d}.png'))
        if i % 10 == 0: s = (time.time()-t0)/(i+1); print(f'  {i+1}/{len(falta)} fotogramas · {s:.1f} s cada uno · faltan ~{math.ceil(s*(len(falta)-i-1)/60)} min', flush=True)
