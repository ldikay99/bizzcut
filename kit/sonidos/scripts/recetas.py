#!/usr/bin/env python3
"""Recetas del banco: qué sonido sale de dónde y cómo se trata. Un nombre publicado no cambia nunca.

Piezas:
  ev(num, i)        golpe número i de la grabación CC0 `num` (separada por silencios)
  todo(num)         la grabación entera
  tiempo(num, a, b) tramo entre a y b segundos
  auto(num, n)      n golpes sueltos elegidos por medidas (duración, nivel, brillo, aislamiento)
  tramo(num, n, s)  n tramos seguidos de unos s segundos (ráfagas reales)
  sint(fn, ...)     sonido de sintesis.py
  mezcla(fn, nums)  varias grabaciones (y a veces síntesis) combinadas por una función de mezclas.py
`nivel` es el RMS de 50 ms más alto, en dBFS: parejo dentro de cada categoría.
"""
import sintesis as S
import mezclas as _Mz
M_fogata, M_llamarada = _Mz.fogata, _Mz.llamarada

RECETAS = []
def R(nombre, uso, etiquetas, piezas, nivel=-20.0, ancla="inicio", numerar=True, **opc):
    RECETAS.append(dict(nombre=nombre, uso=uso, etiquetas=etiquetas, piezas=piezas, nivel=nivel, ancla=ancla, numerar=numerar, opc=opc))
def ev(num, i, **kw): return ("ev", num, i, kw)
def todo(num, **kw): return ("todo", num, kw)
def tiempo(num, a, b, **kw): return ("tiempo", num, a, b, kw)
def auto(num, n, **kw): return ("auto", num, n, kw)
def tramo(num, n, dur, **kw): return ("tramo", num, n, dur, kw)
def sint(fn, **kw): return ("sint", fn, kw)
def mezcla(fn, nums, **kw): return ("mezcla", fn, kw, nums)

# ═════════════ CÁMARA ═════════════
R("camara/obturador", "Obturador de cámara réflex: foto, captura de pantalla, corte entre planos", ["cámara", "foto", "obturador", "transición", "corte"],
  [ev(2394, 0), ev(2395, 0), ev(2544, 0), ev(2544, 1), ev(3022, 1), ev(11, 1)], nivel=-24)
R("camara/obturador_lento", "Obturador con recorrido largo: foto con peso, pausa dramática corta", ["cámara", "foto", "obturador", "lento"],
  [ev(3022, 0), ev(11, 3)], nivel=-24)
R("camara/disparo_corto", "Disparo rápido y seco: transición veloz, serie de fotos", ["cámara", "foto", "rápido", "transición"],
  [ev(985, 2), ev(985, 3), ev(985, 8)], nivel=-24)
R("camara/doble", "Dos disparos seguidos", ["cámara", "foto", "doble"], [ev(985, 1)], nivel=-24)
R("camara/rafaga", "Ráfaga de fotos: varias imágenes que pasan seguidas", ["cámara", "ráfaga", "serie", "transición"],
  [ev(985, 0), ev(985, 4), ev(985, 5)], nivel=-24.5)
R("camara/compacta", "Clic de cámara compacta de plástico: más ligero y juguetón", ["cámara", "clic", "ligero"],
  [todo(2821), todo(2822)], nivel=-24)
R("camara/avance", "Avance del rollo: carrete que pasa a la siguiente foto", ["cámara", "rollo", "mecánico", "siguiente"],
  [todo(2817), todo(2818), todo(2819), todo(2820)], nivel=-24.5)

# ═════════════ RATÓN ═════════════
R("raton/clic", "Clic de ratón o trackpad: el cursor pulsa algo", ["ratón", "clic", "cursor", "interfaz"],
  [todo(1735), todo(1742), todo(1738), todo(1740)], nivel=-24)
R("raton/doble_clic", "Doble clic de ratón o trackpad", ["ratón", "doble clic", "cursor", "abrir"],
  [todo(1736), todo(1743), todo(1739), todo(1741)], nivel=-24)

# ═════════════ TECLADO ═════════════
R("teclado/tecla", "Una tecla de teclado de escritorio: letra que aparece", ["teclado", "tecla", "escribir"],
  [auto(1729, 4, dur=(90, 270), nivel=(-12, -2), brillo=(2500, 9000)), auto(1733, 3, dur=(90, 270), nivel=(-12, -2), brillo=(2500, 9000))], nivel=-25)
R("teclado/tecla_suave", "Tecla de portátil, baja y discreta", ["teclado", "tecla", "portátil", "suave"],
  [auto(1726, 3, dur=(120, 330), nivel=(-12, -2), brillo=(1500, 5000)), auto(1727, 2, dur=(120, 330), nivel=(-12, -3), brillo=(1500, 5000))], nivel=-27)
R("teclado/enter", "Enter: tecla grande, grave y decidida. Enviar, confirmar, ejecutar", ["teclado", "enter", "confirmar", "enviar"],
  [auto(1733, 2, dur=(150, 300), nivel=(-6, 0), brillo=(1500, 4000)), auto(1729, 2, dur=(150, 300), nivel=(-7, 0), brillo=(1500, 4500))], nivel=-25, grave_db=2.0)
R("teclado/barra", "Barra espaciadora: golpe ancho y hueco", ["teclado", "barra", "espacio"],
  [auto(1729, 2, dur=(110, 360), nivel=(-13, -3), brillo=(600, 2300)), auto(1733, 2, dur=(110, 360), nivel=(-13, -3), brillo=(600, 2300))], nivel=-24)
R("teclado/rafaga_corta", "Escritura corta (medio segundo): una palabra", ["teclado", "escribir", "ráfaga", "corta"],
  [tramo(1731, 2, 0.5), tramo(1734, 2, 0.5)], nivel=-25, cola_db=-45, ancla="cero")
R("teclado/rafaga_media", "Escritura media (algo más de un segundo): una frase corta", ["teclado", "escribir", "ráfaga", "media"],
  [tramo(1731, 2, 1.2), tramo(1734, 2, 1.2)], nivel=-25, cola_db=-45, ancla="cero")
R("teclado/rafaga_larga", "Escritura larga (dos a tres segundos): un párrafo o un prompt", ["teclado", "escribir", "ráfaga", "larga"],
  [tramo(1731, 2, 2.5), tramo(1734, 2, 2.5)], nivel=-25, cola_db=-45, ancla="cero")
R("teclado/celular", "Toque de dedo en la pantalla del celular: una letra en el teléfono", ["celular", "teléfono", "tocar", "escribir"],
  [auto(2650, 5, dur=(50, 115), nivel=(-6, 0))], nivel=-26)
R("teclado/celular_rafaga", "Escritura en celular: varios toques seguidos de pulgar", ["celular", "teléfono", "escribir", "ráfaga"],
  [tramo(2650, 3, 1.4, silencio=30.0)], nivel=-26, ancla="cero")

# ═════════════ INTERFAZ ═════════════
R("interfaz/interruptor", "Interruptor: encender, apagar, activar una opción", ["interruptor", "encender", "apagar", "clic"],
  [auto(26, 2, dur=(30, 500), nivel=(-10, 0)), auto(25, 2, dur=(30, 500), nivel=(-10, 0)), todo(2026), todo(2027)], nivel=-26)
R("interfaz/boligrafo", "Clic de bolígrafo: marcar, anotar, empezar a escribir", ["bolígrafo", "clic", "anotar"],
  [auto(810, 4, dur=(90, 340), nivel=(-9, 0), despues_ms=120)], nivel=-25)
R("interfaz/pop", "Pop: algo aparece (etiqueta, ícono, burbuja de texto)", ["pop", "aparece", "interfaz"],
  [sint("pop", semilla=11, f0=400), sint("pop", semilla=12, f0=470, salto=1.8), sint("pop", semilla=13, f0=540, salto=2.0, t60=0.05),
   sint("pop", semilla=14, f0=350, salto=2.2, t60=0.065), sint("pop", semilla=15, f0=620, salto=1.7, t60=0.045)], nivel=-21)
R("interfaz/burbuja", "Burbuja de agua: aparece algo blando, mensaje, globo", ["burbuja", "aparece", "agua", "mensaje"],
  [sint("burbuja", semilla=21, f0=480), sint("burbuja", semilla=22, f0=600, salto=1.9), sint("burbuja", semilla=23, f0=520, n_blips=2),
   sint("burbuja", semilla=24, f0=430, n_blips=3, sep=0.06)], nivel=-21)
R("interfaz/tic", "Tic seco de madera: pasos de una lista, cuenta, marca", ["tic", "lista", "cuenta", "madera"],
  [sint("tic", semilla=31, f=1900), sint("tic", semilla=32, f=2300), sint("tic", semilla=33, f=2750, t60=0.022),
   sint("tic", semilla=34, f=1600, t60=0.034), sint("tic", semilla=35, f=3200, madera=False, t60=0.02)], nivel=-25)
R("interfaz/clic", "Clic blando de interfaz: botón, casilla, selección", ["clic", "botón", "interfaz", "seleccionar"],
  [sint("clic_ui", semilla=41, f=950), sint("clic_ui", semilla=42, f=1150), sint("clic_ui", semilla=43, f=1350, t60=0.024),
   sint("clic_ui", semilla=44, f=800, t60=0.036), sint("clic_ui", semilla=45, f=1600, t60=0.02)], nivel=-25)
R("interfaz/notificacion", "Aviso: llega un mensaje o una notificación (dos notas de marimba o de vidrio)", ["notificación", "aviso", "mensaje"],
  [sint("frase", semilla=51, notas=(659.3, 880.0), sep=0.095), sint("frase", semilla=52, notas=(783.99, 1046.5), sep=0.085, material="vidrio", t60=0.28),
   sint("frase", semilla=53, notas=(587.33, 880.0), sep=0.11, material="metal", t60=0.3), sint("frase", semilla=54, notas=(987.77,), material="vidrio", t60=0.34)], nivel=-20)
R("interfaz/exito", "Éxito: tarea terminada, listo, guardado (tres notas que suben)", ["éxito", "listo", "terminado", "correcto"],
  [sint("frase", semilla=61, notas=(523.25, 659.25, 783.99), sep=0.075, db_por_nota=0.5), sint("frase", semilla=62, notas=(587.33, 880.0, 1174.66), sep=0.08, material="vidrio", t60=0.3),
   sint("frase", semilla=63, notas=(523.25, 783.99, 1046.5, 1318.5), sep=0.062, t60=0.26)], nivel=-20)
R("interfaz/error", "Error: algo no se pudo (dos notas graves y apagadas, sin zumbido)", ["error", "fallo", "no"],
  [sint("frase", semilla=71, notas=(311.13, 233.08), sep=0.13, t60=0.16, dur_nota=0.3), sint("frase", semilla=72, notas=(277.18, 277.18), sep=0.12, t60=0.12, dur_nota=0.25),
   sint("frase", semilla=73, notas=(369.99, 261.63), sep=0.11, material="metal", t60=0.12, dur_nota=0.3)], nivel=-20)

# ═════════════ AIRE (whooshes) ═════════════
# Hechos como los hace un diseñador de sonido: capas de grabaciones reales (vara, cuerda y espada que cortan el aire, tela, bandera,
# viento de foley, papel, aire comprimido) estiradas y afinadas, con acercamiento lento, pico claro, caída de tono al pasar y cruce
# de un lado al otro. El aire sintetizado queda solo de apoyo, 15 dB por debajo. Cada variación tiene su carácter.
_P = dict(_origen="grabaciones CC0 en capas, con aire sintetizado de apoyo")
def _pas(nums, **kw): return ("mezcla", lambda **k: _Mz.pasada(**k), {**_P, **kw}, nums)
def _lat(nums, **kw): return ("mezcla", lambda **k: _Mz.latigazo(**k), {**_P, **kw}, nums)
R("aire/whoosh_corto", "Whoosh corto (un cuarto de segundo): entra un texto, corte rápido. 1 vara · 2 tela · 3 aire fino · 4 pesado · 5 papel", ["whoosh", "corto", "transición", "entra"],
  [_pas([595, 1797], semilla=101, dur=0.26, pico=0.58, capas=[(595, 0, -6), (747, -3, -9)], golpe=(1797, 0, 0, 0), de=-0.6, a=0.6),
   _pas([1104, 13, 573], semilla=102, dur=0.30, pico=0.6, capas=[(1104, -4, -4), (595, 0, -4)], golpe=(573, 2, -3, -2), de=0.6, a=-0.6, doppler=(1, -2.5)),
   _pas([747, 573], semilla=103, dur=0.24, pico=0.6, capas=[(747, -3, -5), (595, 3, -5)], golpe=(573, 7, 4, -3), de=-0.5, a=0.7, oscuro=1400, doppler=(2, -4)),
   _pas([595, 1632, 1800], semilla=104, dur=0.32, pico=0.6, capas=[(595, -7, -4), (1632, -5, -8), (1104, -5, -11)], golpe=(1800, 0, -7, 0), de=0.7, a=-0.5, oscuro=450, doppler=(1, -4)),
   _pas([785, 572], semilla=105, dur=0.28, pico=0.57, capas=[(785, -2, -3), (595, 0, -5)], golpe=(572, 3, 2, -5), de=-0.7, a=0.4, oscuro=1100)],
  nivel=-19, ancla="pico", entra_ms=6.0, umbral_ini=-36.0, corte_adrede=True)
R("aire/whoosh_medio", "Whoosh medio (medio segundo): cambio de escena, movimiento de cámara. 1 vara · 2 tela · 3 aire fino · 4 pesado · 5 papel", ["whoosh", "medio", "transición", "cámara"],
  [_pas([595, 1795], semilla=111, dur=0.5, pico=0.62, capas=[(595, 0, -5), (747, -3, -9)], golpe=(1795, 0, -2, 0), de=-0.7, a=0.7),
   _pas([1632, 1104, 1799], semilla=112, dur=0.58, pico=0.64, capas=[(1632, 0, -3), (1104, -4, -8), (595, 0, -6)], golpe=(1799, 0, -4, -3), de=0.7, a=-0.7, doppler=(1, -3)),
   _pas([747, 595, 572], semilla=113, dur=0.46, pico=0.62, capas=[(747, -3, -5), (595, 3, -5)], golpe=(572, 6, 3, -4), de=-0.6, a=0.8, oscuro=1500, doppler=(2, -4)),
   _pas([595, 1632, 1801], semilla=114, dur=0.62, pico=0.63, capas=[(595, -8, -3), (1632, -7, -8), (1104, -5, -11)], golpe=(1801, 0, -8, 0), de=0.8, a=-0.6, oscuro=420, doppler=(1, -5)),
   _pas([785, 399, 128], semilla=115, dur=0.52, pico=0.6, capas=[(785, -2, -3), (399, -2, -9), (595, 0, -5)], golpe=(128, 0, 0, -5), de=-0.8, a=0.5, entra_golpe=400, oscuro=1000)],
  nivel=-19, ancla="pico", entra_ms=6.0, umbral_ini=-36.0, corte_adrede=True)
R("aire/whoosh_largo", "Whoosh largo (un segundo o más): vuelo de cámara, recorrido, barrido amplio. 1 viento y cuerda · 2 bandera · 3 aire fino · 4 pesado", ["whoosh", "largo", "transición", "vuelo"],
  [_pas([595, 1796], semilla=121, dur=1.0, pico=0.66, capas=[(595, 0, -4), (747, -3, -9)], golpe=(1796, 0, -3, -1), de=-0.8, a=0.8, forma=2.6),
   _pas([1632, 595, 1801], semilla=122, dur=1.25, pico=0.66, capas=[(1632, -2, -3), (595, -3, -6), (747, -4, -10)], golpe=(1801, 0, -6, -2), de=0.8, a=-0.8, forma=2.8, doppler=(1, -3.5)),
   _pas([747, 595, 128], semilla=123, dur=0.9, pico=0.65, continua=True, capas=[(747, -4, -5), (595, 2, -5)], golpe=(128, 0, 2, -4), de=-0.7, a=0.9, entra_golpe=400, oscuro=1300, forma=2.5, doppler=(2, -4)),
   _pas([595, 146, 1796], semilla=124, dur=1.5, pico=0.68, capas=[(595, -9, -3), (146, -5, -7), (1104, -6, -11)], golpe=(1796, 0, -10, 0), de=0.9, a=-0.7, oscuro=380, forma=3.0, doppler=(1, -5))],
  nivel=-19, ancla="pico", entra_ms=6.0, umbral_ini=-36.0, corte_adrede=True)
R("aire/whoosh_suave", "Whoosh suave y grave: movimiento lento, fundido, algo que pasa por detrás. 1 viento · 2 tela gruesa · 3 abrigo", ["whoosh", "suave", "lento", "fondo"],
  [_pas([595, 1802], semilla=131, dur=0.7, pico=0.6, capas=[(595, -6, -3)], golpe=(1802, 0, -9, -6), de=-0.5, a=0.5, oscuro=350, cola=3.2, doppler=(0.5, -2), apoyo_db=-18),
   _pas([1632, 595], semilla=132, dur=0.9, pico=0.6, capas=[(1632, -9, -3), (595, -8, -6)], de=0.5, a=-0.5, oscuro=320, cola=3.0, doppler=(0.5, -2), apoyo_db=-18),
   _pas([1104, 595, 1797], semilla=133, dur=0.55, pico=0.6, capas=[(1104, -9, -5), (595, -5, -4)], golpe=(1797, 0, -10, -7), de=-0.4, a=0.6, oscuro=420, cola=3.4, doppler=(0.5, -2), apoyo_db=-18)],
  nivel=-21, ancla="pico", entra_ms=6.0, umbral_ini=-36.0, corte_adrede=True)
R("aire/whip", "Latigazo: corte muy rápido, giro, texto que entra de golpe. 1 espada · 2 con tela · 3 con chasquido · 4 vara fina", ["whip", "latigazo", "rápido", "corte"],
  [_lat([573], paso=(573, 2, 5.0)), _lat([572, 13], paso=(572, 7, 6.0), tela=(13, 0, 0, -6), de=0.5, a=-0.5),
   _lat([573, 2949], paso=(573, 8, 4.0), chasquido_db=-9), _lat([1802], paso=(1802, 0, 9.0), de=0.6, a=-0.4)], nivel=-19, ancla="pico", entra_ms=3.0, corte_adrede=True)

# ═════════════ MOVIMIENTO ═════════════
R("movimiento/subida", "Subida corta: algo crece, carga o se acerca; corta en seco justo en el cambio. 1 aire y vara · 2 tela · 3 viento grave", ["subida", "riser", "crece", "antes del corte"],
  [_pas([595, 1795], semilla=201, dur=0.72, pico=0.62, capas=[(595, 0, -4), (747, -3, -9)], reverso=(1795, 0, 0, -3), doppler=(-2, 3), forma=2.6, corta="despues", de=-0.3, a=0.3),
   _pas([1632, 1104, 1796], semilla=202, dur=1.05, pico=0.62, capas=[(1632, 0, -3), (1104, 0, -8)], reverso=(1796, 0, -2, -3), doppler=(-3, 4), forma=2.8, corta="despues", de=0.4, a=-0.2),
   _pas([595, 146, 1801], semilla=203, dur=1.4, pico=0.62, capas=[(595, -5, -3), (146, 0, -8)], reverso=(1801, 0, -5, -2), doppler=(-4, 4), forma=3.0, corta="despues", oscuro=450, de=-0.5, a=0.2)],
  nivel=-19, ancla="pico", entra_ms=6.0, umbral_ini=-36.0, corte_adrede=True)
R("movimiento/bajada", "Bajada corta: algo se apaga, cae o se aleja. 1 vara · 2 tela · 3 pesado", ["bajada", "cae", "se apaga"],
  [_pas([595, 1799], semilla=211, dur=0.75, pico=0.4, capas=[(595, 0, -4), (747, -3, -9)], golpe=(1799, 0, -2, -2), doppler=(2, -6), cola=2.2, corta="antes", de=-0.2, a=0.5),
   _pas([1632, 1800], semilla=212, dur=1.15, pico=0.4, capas=[(1632, -2, -3)], golpe=(1800, 0, -5, -2), doppler=(2, -7), cola=2.2, corta="antes", de=0.2, a=-0.5),
   _pas([595, 146, 1796], semilla=213, dur=1.55, pico=0.4, capas=[(595, -6, -3), (146, -4, -8)], golpe=(1796, 0, -9, -1), doppler=(2, -8), cola=2.2, corta="antes", oscuro=420, de=-0.3, a=0.6)],
  nivel=-19, corte_adrede=True)
R("movimiento/deslizar", "Deslizar con el dedo: pasar una tarjeta, swipe, mover un panel. 1 tela · 2 papel · 3 cepillo fino · 4 tela y papel, más largo", ["deslizar", "swipe", "panel", "dedo"],
  [_pas([1104], semilla=221, dur=0.24, pico=0.5, capas=[(1104, 2, 0)], forma=1.6, cola=3.5, oscuro=2200, techo=6500, doppler=(0.5, -1.5), apoyo_db=None, presencia=0.0, _origen="grabaciones CC0 en capas", de=-0.35, a=0.35),
   _pas([785, 1104], semilla=222, dur=0.3, pico=0.5, capas=[(785, 0, 0), (1104, 0, -8)], forma=1.6, cola=3.5, oscuro=1800, techo=6500, doppler=(0.5, -1.5), apoyo_db=None, presencia=0.0, _origen="grabaciones CC0 en capas", de=0.35, a=-0.35),
   _pas([1961, 1104], semilla=223, dur=0.2, pico=0.5, capas=[(1961, 3, 0), (1104, 4, -8)], forma=1.5, cola=3.5, oscuro=2600, techo=6500, doppler=(0.5, -1.5), apoyo_db=None, presencia=0.0, _origen="grabaciones CC0 en capas", de=-0.3, a=0.4),
   _pas([1104, 785], semilla=224, dur=0.36, pico=0.48, capas=[(1104, -2, 0), (785, -2, -5)], forma=1.7, cola=3.2, oscuro=1500, techo=6500, doppler=(0.5, -2), apoyo_db=None, presencia=0.0, _origen="grabaciones CC0 en capas", de=0.4, a=-0.3)],
  nivel=-23, ancla="pico", entra_ms=5.0, umbral_ini=-36.0, corte_adrede=True)

# ═════════════ GOLPES ═════════════
R("golpes/suave", "Golpe suave, de cojín: algo se posa, aterriza una tarjeta", ["golpe", "suave", "aterriza", "posa"],
  [sint("golpe", semilla=301), sint("golpe", semilla=302, f=(150, 70), t60=0.11), sint("golpe", semilla=303, f=(110, 50), t60=0.15, ruido_db=-10),
   sint("golpe", semilla=304, f=(170, 80), t60=0.09, banda=(200, 1600))], nivel=-18)
R("golpes/cuerpo", "Golpe con cuerpo, seco y grave: sello, título que cae, remate", ["golpe", "cuerpo", "impacto", "título"],
  [sint("golpe", semilla=311, f=(170, 46), t60=0.24, ruido_db=-5, banda=(90, 2600), ruido_t60=0.03, dur=0.45, empuje=3),
   sint("golpe", semilla=312, f=(150, 42), t60=0.28, ruido_db=-6, banda=(80, 2000), ruido_t60=0.035, dur=0.5, empuje=3),
   sint("golpe", semilla=313, f=(200, 52), t60=0.2, ruido_db=-4, banda=(100, 3400), ruido_t60=0.025, dur=0.4, empuje=4),
   sint("golpe", semilla=314, f=(130, 40), t60=0.32, ruido_db=-7, banda=(70, 1600), ruido_t60=0.04, dur=0.55, empuje=2)], nivel=-15)

# ═════════════ PAPEL ═════════════
R("papel/pagina", "Pasar una página: cambio de página, siguiente punto, nota que cae", ["papel", "página", "pasar", "siguiente"],
  [todo(2213), todo(2215), todo(2216), todo(164)], nivel=-22, hp=120, ancla="pico")

# ═════════════ AGUA ═════════════
R("agua/gota", "Gota de agua que cae", ["agua", "gota", "cae"],
  [auto(1384, 3, dur=(30, 500), nivel=(-10, 0)), auto(1385, 2, dur=(30, 500), nivel=(-10, 0))], nivel=-22)

# ═════════════════════════ AMPLIACIÓN (versión 1.1 en adelante) ═════════════════════════
R("camara/enfoque", "Motor de enfoque automático: la cámara busca foco antes de disparar", ["cámara", "foco", "enfoque", "motor"],
  [ev(688, 1), ev(688, 7), ev(688, 12)], nivel=-27, limpiar=1.0)

# ── aire grabado ──
R("aire/paso", "Paso de aire grabado de verdad (vara que corta el aire): movimiento con cuerpo, más grave que el whoosh diseñado", ["whoosh", "real", "paso", "movimiento"],
  [todo(1797), todo(1802), todo(1798), todo(1799), todo(1795), todo(1801), todo(1800), todo(1796)], nivel=-19, ancla="pico", hp=60, entra_ms=4.0)
R("aire/paso_corto", "Pasada de aire muy corta y grave, grabada: gesto rápido de mano, objeto que cruza", ["whoosh", "real", "corto", "gesto"],
  [auto(572, 3, dur=(120, 260), nivel=(-8, 0)), auto(573, 3, dur=(110, 260), nivel=(-8, 0))], nivel=-19, ancla="pico", hp=60, entra_ms=3.0)

# ── agua y frío ──
R("agua/burbuja", "Burbuja de agua real que revienta: aparece algo pequeño, pop mojado", ["agua", "burbuja", "pop", "aparece"],
  [auto(1074, 6, dur=(35, 110), nivel=(-10, 0))], nivel=-22)
R("agua/chapuzon", "Chapuzón pequeño: algo cae al agua", ["agua", "salpicar", "cae"],
  [todo(1529), todo(1530), todo(1534), todo(1532)], nivel=-20, max_s=1.6)
R("agua/chapuzon_grande", "Chapuzón grande", ["agua", "salpicar", "grande"], [ev(1520, 0)], nivel=-19, max_s=2.2, numerar=False)
R("agua/servir", "Servir agua en un vaso", ["agua", "servir", "vaso", "llenar"], [ev(1242, 1)], nivel=-22, numerar=False)
R("agua/gota_metal", "Gota que cae sobre metal: más aguda y con timbre", ["agua", "gota", "metal"],
  [auto(1382, 4, dur=(30, 600), nivel=(-10, 0))], nivel=-22)
R("frio/hielo_vaso", "Cubos de hielo que caen en un vaso", ["hielo", "vaso", "frío", "cubos"],
  [todo(2123), todo(2124), todo(2125), todo(2126), todo(2127), todo(2128)], nivel=-21)
R("frio/hielo_crujido", "Hielo que cruje y se quiebra: algo se congela o se rompe", ["hielo", "crujido", "congelar", "romper"],
  [todo(2207), todo(2206), ev(2205, 0), todo(2208)], nivel=-20, ancla="pico")
R("frio/nieve_paso", "Pisada en la nieve: crujido blando", ["nieve", "paso", "crujido", "frío"],
  [auto(2890, 4, dur=(700, 1300), nivel=(-8, 0), aislado_ms=-10, despues_ms=-10)], nivel=-22, limpiar=1.0, ancla="pico")

# ── fuego y vapor ──
R("fuego/encendedor", "Encendedor: chispa y llama", ["fuego", "encender", "chispa", "encendedor"], [ev(49, 0)], nivel=-24, cola_db=-45)
R("fuego/fosforo", "Fósforo que prende", ["fuego", "fósforo", "prender", "encender"], [ev(1271, 3), ev(4, 0)], nivel=-22)
R("fuego/fogata", "Fogata: chisporroteo de leña sobre el rumor de la llama, dos segundos para poner debajo", ["fuego", "fogata", "chisporroteo", "leña"],
  [mezcla(M_fogata, [2857, 1340], semilla=1, t0=5.0), mezcla(M_fogata, [2857, 1340], semilla=2, t0=21.0), mezcla(M_fogata, [2857, 1340], semilla=3, t0=36.0)],
  nivel=-22, ancla="cero", corte_adrede=True, cola_db=-70)
R("fuego/siseo", "Agua sobre algo caliente: siseo de vapor, algo se apaga o se derrite", ["vapor", "siseo", "caliente", "apagar"],
  [auto(202, 4, dur=(1500, 3800), nivel=(-10, 0), aislado_ms=-10, despues_ms=-10)], nivel=-21, max_s=1.3)
R("fuego/vapor", "Vapor diseñado: chorro que sale de golpe y se apaga; algo caliente, una cafetera, presión que se suelta", ["vapor", "chorro", "presión", "caliente"],
  [sint("vapor", semilla=1, dur=0.6), sint("vapor", semilla=2, dur=0.95, f=(2000, 5500, 3600)), sint("vapor", semilla=3, dur=1.4, f=(3000, 7500, 4800), ataque=0.035)], nivel=-22)

# ── madera ──
R("madera/toque", "Toque de nudillos en madera", ["madera", "toque", "golpe", "puerta"], [auto(95, 4, dur=(150, 330), nivel=(-8, 0))], nivel=-18, hp=40)
R("madera/mazo", "Mazo de madera, un golpe seco: decisión, remate", ["madera", "mazo", "golpe", "remate"], [todo(1588)], nivel=-19, numerar=False)
R("madera/baquetas", "Dos baquetas que chocan: cuenta, marca de ritmo", ["madera", "baquetas", "tic", "cuenta"], [auto(1969, 3, dur=(90, 160), nivel=(-6, 0), despues_ms=-10), auto(1489, 2, dur=(90, 160), nivel=(-6, 0), despues_ms=-10)], nivel=-23)
R("madera/ramita", "Ramita que se quiebra: chasquido seco", ["madera", "ramita", "quebrar", "chasquido"], [auto(1299, 3, dur=(50, 130), nivel=(-12, 0)), ev(1300, 0)], nivel=-24)
R("madera/tabla", "Golpe grave en tablas: paso firme, algo pesado que se apoya", ["madera", "golpe", "grave", "tabla"], [auto(1025, 4, dur=(110, 200), nivel=(-8, 0))], nivel=-17, hp=35)
R("madera/cajon_abrir", "Cajón de madera que se abre", ["cajón", "abrir", "madera", "deslizar"], [todo(1499), ev(1267, 0)], nivel=-20, hp=45, ancla="pico")
R("madera/cajon_cerrar", "Cajón de madera que se cierra", ["cajón", "cerrar", "madera"], [todo(1500), ev(1267, 1)], nivel=-19, hp=45, ancla="pico")

# ── metal y vidrio ──
R("metal/campanilla", "Campanilla de máquina de escribir: fin de línea, aviso, caja", ["campana", "aviso", "metal", "ding"], [todo(2844), todo(2845)], nivel=-21, max_s=1.3)
R("metal/triangulo", "Triángulo: brillo, idea, detalle fino", ["triángulo", "brillo", "metal", "ding"], [todo(1687)], nivel=-22, max_s=1.6, numerar=False)
R("metal/lata", "Lata que se golpea", ["metal", "lata", "golpe"], [ev(246, 0)], nivel=-21, numerar=False, mono=True)
R("vidrio/brindis", "Choque de copas, corto", ["vidrio", "copa", "brindis", "clink"], [todo(1323), todo(1325)], nivel=-23)
R("vidrio/copa_larga", "Copa que queda sonando: brindis con cola", ["vidrio", "copa", "brindis", "resonar"], [todo(2886), todo(2888)], nivel=-23, max_s=1.5)
R("vidrio/botella", "Dos botellas que chocan", ["vidrio", "botella", "clink"], [auto(487, 4, dur=(90, 220), nivel=(-8, 0))], nivel=-23)
R("vidrio/vaso_mesa", "Vaso que se apoya en la mesa", ["vidrio", "vaso", "mesa", "apoyar"], [auto(1204, 4, dur=(140, 420), nivel=(-12, 0))], nivel=-20, hp=40)

# ── dinero ──
R("dinero/moneda", "Moneda que cae sobre otras o en una mesa", ["moneda", "dinero", "caer", "pago"],
  [auto(193, 3, dur=(60, 700), nivel=(-12, 0)), auto(194, 3, dur=(60, 700), nivel=(-12, 0))], nivel=-23)
R("dinero/moneda_vaso", "Moneda que cae en un vaso: ahorro, propina", ["moneda", "dinero", "vaso", "ahorro"], [todo(339), todo(340)], nivel=-23)

# ── tela ──
R("tela/sacudida", "Tela que se sacude: algo se despliega, capa, cortina", ["tela", "sacudir", "desplegar"], [auto(13, 4, dur=(100, 320), nivel=(-8, 0))], nivel=-23, ancla="pico")
R("tela/bandera", "Golpe de tela grande al viento", ["tela", "bandera", "viento", "ondear"], [todo(1787), todo(1788)], nivel=-20, ancla="pico", hp=45)

# ── objetos ──
R("objetos/cremallera", "Cremallera: abrir o cerrar un bolso, una chaqueta, una sección", ["cremallera", "cierre", "abrir", "cerrar"],
  [todo(3325), todo(3326), todo(3327), todo(1864), todo(1863)], nivel=-23, ancla="pico")
R("objetos/tijeras", "Tijeras que cortan: recortar, cortar un clip", ["tijeras", "cortar", "recortar"], [auto(8, 4, dur=(450, 1300), nivel=(-12, 0), aislado_ms=-10, despues_ms=-10)], nivel=-24)
R("objetos/cinta_adhesiva", "Cinta adhesiva que se despega del rollo", ["cinta", "adhesiva", "pegar", "despegar"], [auto(297, 3, dur=(200, 450), nivel=(-10, 0), aislado_ms=-10, despues_ms=-10)], nivel=-22, ancla="pico", max_s=1.5)
R("objetos/velcro", "Velcro que se abre", ["velcro", "abrir", "despegar"], [auto(629, 3, dur=(200, 2500), nivel=(-10, 0))], nivel=-22, ancla="pico", max_s=1.5)
R("objetos/corcho", "Corcho que sale de la botella: pop grande, celebración", ["corcho", "pop", "botella", "celebrar"], [ev(211, 1), todo(648), todo(878)], nivel=-19, hp=45)
R("objetos/burbuja_plastico", "Burbuja de plástico de embalaje que revienta", ["plástico", "burbuja", "reventar", "pop"], [auto(462, 4, dur=(100, 220), nivel=(-6, 0))], nivel=-24)
R("objetos/cerradura", "Cerradura de puerta: pestillo que gira y encaja", ["cerradura", "puerta", "llave", "cerrar"], [ev(37, 0), ev(37, 1), ev(37, 2)], nivel=-23)
R("objetos/puerta", "Puerta liviana que se abre o se cierra", ["puerta", "abrir", "cerrar"], [auto(224, 4, dur=(500, 950), nivel=(-12, 0))], nivel=-19, hp=40, ancla="pico")

# ── rebotes ──
R("rebotes/pelota", "Pelota de tenis que rebota una vez", ["rebote", "pelota", "bote"], [auto(584, 2, dur=(90, 220), nivel=(-8, 0))], nivel=-19, hp=45)
R("rebotes/pingpong", "Pelota de ping-pong, un bote", ["rebote", "ping-pong", "bote", "ligero"], [auto(2237, 3, dur=(28, 70), nivel=(-6, 0)), auto(2238, 2, dur=(28, 70), nivel=(-6, 0))], nivel=-25)
R("rebotes/pingpong_serie", "Pelota de ping-pong que rebota hasta quedarse quieta", ["rebote", "ping-pong", "serie", "caída"], [todo(2236), todo(2239)], nivel=-25, cola_db=-45)
R("rebotes/canica", "Canica de vidrio que rebota hasta detenerse", ["rebote", "canica", "vidrio", "serie"], [todo(2241), todo(2240)], nivel=-25, cola_db=-45)
R("rebotes/bola_metal", "Bola de metal que rebota hasta detenerse", ["rebote", "metal", "bola", "serie"], [todo(2242)], nivel=-25, cola_db=-45, numerar=False)

# ── papel ──
R("papel/rasgar", "Papel que se rasga", ["papel", "rasgar", "romper"], [todo(3239), ev(3241, 0), auto(18, 2, dur=(200, 2000), nivel=(-10, 0))], nivel=-21, ancla="pico")
R("papel/arrugar", "Papel que se arruga hasta hacerse bola: descartar, borrar", ["papel", "arrugar", "descartar", "borrar"], [todo(1220), todo(1223)], nivel=-21, ancla="pico", max_s=1.8)
R("papel/hoja", "Hoja suelta que se mueve o se posa", ["papel", "hoja", "mover", "posar"], [auto(785, 5, dur=(150, 1200), nivel=(-12, 0))], nivel=-23, ancla="pico")
R("papel/libro", "Libro que se cierra de golpe", ["libro", "cerrar", "golpe", "papel"], [todo(1411), todo(1410), todo(1412)], nivel=-18, hp=40)

# ── escritura a mano ──
R("escritura/lapiz", "Lápiz que escribe un trazo en papel", ["lápiz", "escribir", "trazo", "papel"], [auto(3233, 2, dur=(300, 1500), nivel=(-14, 0), aislado_ms=-10, despues_ms=-10), auto(3234, 2, dur=(300, 1500), nivel=(-14, 0), aislado_ms=-10, despues_ms=-10), auto(3235, 2, dur=(300, 1500), nivel=(-14, 0), aislado_ms=-10, despues_ms=-10), auto(221, 2, dur=(300, 1500), nivel=(-14, 0), aislado_ms=-10, despues_ms=-10)], nivel=-24, limpiar=0.8, ancla="pico")
R("escritura/marcador", "Marcador de pizarra: trazo que chirría suave", ["marcador", "pizarra", "escribir", "trazo"], [auto(807, 5, dur=(450, 1100), nivel=(-15, 0), aislado_ms=-10, despues_ms=-10)], nivel=-24, limpiar=0.7, ancla="pico")
R("escritura/rotulador", "Rotulador que colorea: trazos largos", ["rotulador", "colorear", "trazo", "subrayar"], [auto(1426, 3, dur=(300, 3500), nivel=(-12, 0), aislado_ms=-10, despues_ms=-10)], nivel=-24, limpiar=0.8, ancla="pico", max_s=1.6)

# ── tiempo ──
R("tiempo/tic", "Un tic de reloj mecánico", ["reloj", "tic", "tiempo"], [auto(2655, 5, dur=(35, 75), nivel=(-5, 0))], nivel=-26)
R("tiempo/tictac", "Reloj mecánico: dos segundos de tic-tac para poner debajo", ["reloj", "tic-tac", "tiempo", "espera"], [tramo(1372, 3, 2.0, silencio=30.0)], nivel=-26, ancla="cero", cola_db=-45)
R("tiempo/segundero", "Segundero de reloj de pared: un tic por segundo", ["reloj", "segundero", "tiempo"], [auto(7, 4, dur=(120, 260), nivel=(-9, 0))], nivel=-25)
R("tiempo/cronometro", "Cronómetro: tres segundos de tics rápidos", ["cronómetro", "tiempo", "cuenta", "prisa"], [tramo(2138, 2, 3.0, silencio=30.0)], nivel=-26, ancla="cero", cola_db=-45)
R("tiempo/cuerda", "Dar cuerda a un reloj", ["reloj", "cuerda", "mecánico", "girar"], [auto(1674, 3, dur=(400, 1000), nivel=(-8, 0))], nivel=-24)

# ── cuerpo ──
R("cuerpo/latido", "Un latido de corazón (dos golpes)", ["latido", "corazón", "tensión", "emoción"], [tramo(1929, 2, 0.42, silencio=30.0, min_golpes=2, margen=(0.6, 1.5)), tramo(1930, 2, 0.42, silencio=30.0, min_golpes=2, margen=(0.6, 1.5))], nivel=-16, hp=25, ancla="cero")
R("cuerpo/latidos", "Corazón que late: tres segundos para poner debajo", ["latido", "corazón", "serie", "tensión"], [tramo(1929, 1, 3.0, silencio=30.0), tramo(1930, 1, 3.0, silencio=30.0)], nivel=-16, hp=25, ancla="cero")


def CAMBIA(nombre, piezas=None, **kw):
    """Rehace un sonido ya publicado sin cambiarle el nombre (mejor material, misma función)."""
    r = next(x for x in RECETAS if x["nombre"] == nombre)
    if piezas is not None: r["piezas"] = piezas
    for k in ("nivel", "ancla", "uso", "etiquetas"):
        if k in kw: r[k] = kw.pop(k)
    r["opc"].update(kw)

# ═════════ Lo que en la versión 1 era síntesis y se rehízo con grabaciones (mismo nombre) ═════════
CAMBIA("interfaz/pop", [auto(1038, 3, dur=(80, 135), nivel=(-8, 0)), ev(1261, 0), todo(547)], nivel=-21,
       uso="Pop grabado (chasquido de lengua, ventosa, tapa): algo aparece — etiqueta, ícono, burbuja de texto")
CAMBIA("interfaz/tic", [auto(466, 3, dur=(100, 150), nivel=(-7, 0)), auto(1488, 2, dur=(100, 140), nivel=(-5, 0), despues_ms=-10)], nivel=-24,
       uso="Tic seco de madera (bloque y baquetas): pasos de una lista, cuenta, marca")
CAMBIA("interfaz/clic", [ev(29, 1), ev(29, 3), ev(29, 2), todo(2028), ev(54, 2)], nivel=-27,
       uso="Clic pequeño y blando grabado (botón de plástico, microinterruptor, tapa): botón, casilla, selección")
CAMBIA("interfaz/burbuja", [auto(150, 4, dur=(150, 480), nivel=(-22, 0), aislado_ms=-10, despues_ms=-10)], nivel=-22,
       uso="Burbujas sopladas en agua: aparece algo blando, mensaje, globo de texto")
CAMBIA("golpes/suave", [auto(576, 4, dur=(150, 280), nivel=(-8, 0))], nivel=-19, hp=35,
       uso="Golpe suave grabado (bolso de lona contra el piso): algo se posa, aterriza una tarjeta")
CAMBIA("golpes/cuerpo", [todo(2016), ev(560, 0), ev(560, 2), ev(2452, 0)], nivel=-16, hp=28, max_s=0.7,
       uso="Golpe con cuerpo, grave y seco (golpe de palma, parche, caída): sello, título que cae, remate")

# ═════════ Segunda tanda de grabaciones ═════════
R("interfaz/pop_suave", "Pop diseñado, redondo y limpio (sin grabación): para cuando el pop grabado pesa demasiado", ["pop", "aparece", "suave", "diseñado"],
  [sint("pop", semilla=11, f0=400), sint("pop", semilla=13, f0=540, salto=2.0, t60=0.05), sint("pop", semilla=14, f0=350, salto=2.2, t60=0.065)], nivel=-21)
R("camara/claqueta", "Claqueta de cine: empieza la toma, acción, corte", ["claqueta", "cine", "acción", "toma"], [auto(1011, 4, dur=(70, 120), nivel=(-6, 0))], nivel=-23)
R("aire/soplo", "Soplido de verdad: apagar una vela, quitar el polvo, empujar algo con aire", ["soplo", "aire", "soplar", "real"],
  [todo(1602), ev(1603, 1), auto(747, 3, dur=(700, 1300), nivel=(-9, 0), aislado_ms=-10, despues_ms=-10)], nivel=-21, ancla="pico", entra_ms=4.0)
R("aire/spray", "Aerosol: rociar, pintar con spray, limpiar", ["spray", "aerosol", "rociar"], [auto(43, 2, dur=(500, 800), nivel=(-9, 0)), ev(44, 0), ev(44, 2)], nivel=-23, ancla="pico", limpiar=0.8)
R("aire/latigo", "Chasquido de látigo real: corte seco y con aire", ["látigo", "chasquido", "corte"], [todo(2949)], nivel=-20, numerar=False, max_s=0.6)
R("oficina/grapadora", "Grapadora: unir, fijar, confirmar con golpe", ["grapadora", "oficina", "fijar", "golpe"], [ev(1580, 0), ev(9, 1)], nivel=-21)
R("oficina/cutter", "Cúter que saca la cuchilla: trinquete corto, ajustar una medida", ["cúter", "trinquete", "ajustar", "medir"], [auto(443, 4, dur=(250, 520), nivel=(-6, 0))], nivel=-24)
R("oficina/corte_cinta", "Corte de una etiqueta o una cinta", ["corte", "cinta", "etiqueta"], [todo(1621)], nivel=-22, numerar=False)
R("oficina/tiza", "Tiza en la pizarra: un trazo", ["tiza", "pizarra", "escribir", "trazo"], [auto(541, 4, dur=(200, 520), nivel=(-18, 0), aislado_ms=-10, despues_ms=-10)], nivel=-23, ancla="pico", limpiar=0.6)
R("escritura/marcador_grueso", "Marcador permanente: trazo largo y firme", ["marcador", "permanente", "trazo", "subrayar"],
  [auto(220, 4, dur=(600, 1700), nivel=(-13, 0), aislado_ms=-10, despues_ms=-10)], nivel=-24, ancla="pico", limpiar=0.7)
R("metal/timbre", "Timbre de mostrador: atención, pedido listo, venta", ["timbre", "mostrador", "aviso", "venta"], [todo(479), todo(2531), todo(2533)], nivel=-21, max_s=1.6)
R("metal/campanita", "Campanita de mano", ["campana", "aviso", "ding"], [todo(292), todo(293), todo(294)], nivel=-23, max_s=1.5)
R("metal/ding", "Ding de horno: listo, terminado", ["ding", "listo", "terminado", "campana"], [todo(1631)], nivel=-22, numerar=False)
R("metal/triangulo_apagado", "Triángulo apagado con la mano: ding corto", ["triángulo", "ding", "corto"], [todo(1690)], nivel=-22, numerar=False, max_s=1.0)
R("metal/crotalos", "Crótalos de dedo: brillo fino, detalle, magia discreta", ["crótalos", "brillo", "ding", "fino"], [todo(2274)], nivel=-23, numerar=False, max_s=1.5)
R("metal/barra", "Barra de metal que cae: algo pesado y metálico toca el piso", ["metal", "caída", "barra", "golpe"], [todo(1772), todo(1773)], nivel=-19, hp=40)
R("objetos/llaves", "Manojo de llaves que se mueve o se deja en la mesa", ["llaves", "metal", "dejar"], [auto(87, 3, dur=(380, 700), nivel=(-8, 0)), auto(445, 3, dur=(300, 1000), nivel=(-12, 0), aislado_ms=-10, despues_ms=-10)], nivel=-24)
R("objetos/trinquete", "Trinquete: mecanismo que avanza por dientes, ajustar, dar vueltas", ["trinquete", "mecanismo", "ajustar", "girar"],
  [auto(794, 3, dur=(200, 800), nivel=(-8, 0), aislado_ms=-10, despues_ms=-10), auto(795, 2, dur=(250, 700), nivel=(-8, 0), aislado_ms=-10, despues_ms=-10)], nivel=-24)
R("objetos/destapar", "Tapa de botella que salta", ["destapar", "botella", "tapa", "abrir"], [todo(1932), auto(1392, 3, dur=(250, 330), nivel=(-6, 0))], nivel=-23)
R("objetos/globo", "Globo que revienta", ["globo", "reventar", "pop", "sorpresa"], [ev(551, 0), ev(551, 1), ev(551, 2)], nivel=-19, hp=40)
R("objetos/bolsa", "Bolsa de plástico crujiente que se manipula", ["bolsa", "plástico", "crujir", "empaque"], [auto(1433, 3, dur=(300, 2200), nivel=(-10, 0), aislado_ms=-10, despues_ms=-10)], nivel=-23, ancla="pico", max_s=1.4)
R("objetos/botella_plastico", "Botella de plástico que se aplasta", ["plástico", "botella", "aplastar"], [todo(775)], nivel=-21, numerar=False, max_s=1.6, ancla="pico")
R("objetos/cierre_electrico", "Cierre eléctrico: seguro que se activa", ["cierre", "seguro", "bloquear", "eléctrico"], [auto(190, 3, dur=(250, 330), nivel=(-6, 0))], nivel=-21)
R("objetos/dados", "Dados que ruedan en una mesa de madera", ["dados", "azar", "rodar", "juego"], [auto(581, 3, dur=(450, 950), nivel=(-8, 0), aislado_ms=-10, despues_ms=-10), auto(582, 2, dur=(450, 950), nivel=(-8, 0), aislado_ms=-10, despues_ms=-10)], nivel=-22, limpiar=0.8)
R("caidas/piedra", "Piedra que cae al suelo", ["caída", "piedra", "golpe"], [auto(1022, 4, dur=(140, 280), nivel=(-10, 0))], nivel=-20, hp=40)
R("caidas/vaso_plastico", "Vaso de plástico que cae y rebota", ["caída", "plástico", "vaso", "rebote"], [auto(630, 4, dur=(100, 520), nivel=(-12, 0))], nivel=-22)
R("caidas/plato_roto", "Plato que se rompe", ["caída", "plato", "romper", "vidrio"], [ev(1643, 0)], nivel=-19, numerar=False)
R("caidas/cuerpo", "Caída pesada y blanda: algo grande se desploma", ["caída", "pesado", "desplomar"], [todo(2452)], nivel=-17, numerar=False, hp=30)
R("cuerpo/chasquido", "Chasquido de dedos: así de fácil, listo, cambio", ["chasquido", "dedos", "fácil", "cambio"], [auto(483, 5, dur=(100, 150), nivel=(-8, 0))], nivel=-23)
R("cuerpo/frotar_manos", "Manos que se frotan: manos a la obra", ["manos", "frotar", "empezar"], [auto(663, 3, dur=(800, 1900), nivel=(-10, 0), aislado_ms=-10, despues_ms=-10)], nivel=-25, ancla="pico", limpiar=1.0, max_s=1.5)
R("cuerpo/dedos_mesa", "Dedos que tamborilean en la mesa: espera, impaciencia", ["dedos", "tamborilear", "espera"], [auto(1427, 3, dur=(380, 760), nivel=(-6, 0), aislado_ms=-10, despues_ms=-10)], nivel=-21, hp=40, limpiar=0.6)
R("cinta/rebobinar", "Cinta de casete que retrocede: rebobinar, volver atrás, repetir", ["rebobinar", "cinta", "atrás", "repetir"], [todo(2156), todo(2154), todo(2155)], nivel=-22, ancla="cero", limpiar=0.6, entra_ms=8.0)
R("vidrio/toque", "Copas que se rozan y se tocan", ["vidrio", "copa", "toque"], [auto(1203, 4, dur=(140, 260), nivel=(-10, 0))], nivel=-24)
R("vidrio/frotar", "Trapo que frota un vidrio: limpiar, dejar reluciente", ["vidrio", "limpiar", "frotar", "chirrido"], [auto(689, 3, dur=(200, 450), nivel=(-7, 0))], nivel=-22, ancla="pico")
R("cocina/cucharita", "Cucharita contra un plato", ["cuchara", "plato", "cocina", "toque"], [auto(1196, 4, dur=(230, 330), nivel=(-20, 0), aislado_ms=-10, despues_ms=-10)], nivel=-25)
R("cocina/tabla_corte", "Cuchillo que corta sobre tabla", ["cuchillo", "tabla", "cortar", "cocina"], [auto(2068, 3, dur=(250, 330), nivel=(-12, 0), aislado_ms=-10, despues_ms=-10)], nivel=-22)
R("agua/gas_abrir", "Botella con gas que se abre: fsss", ["gas", "botella", "abrir", "fresco"], [todo(811)], nivel=-22, numerar=False, max_s=1.5)
R("frio/escarcha", "Hielo que se despega y cruje fino: escarcha, descongelar", ["hielo", "escarcha", "crujir", "descongelar"], [ev(2219, 0), ev(2219, 1)], nivel=-22, ancla="pico")
R("frio/hielo_derretir", "Hielo que se derrite: crepitar fino, dos segundos para poner debajo", ["hielo", "derretir", "crepitar", "fondo"],
  [tiempo(2209, 2.0, 4.2), tiempo(2209, 9.0, 11.2)], nivel=-24, ancla="cero", entra_ms=60.0, sale_ms=350.0, max_s=2.2, limpiar=0.8, umbral_ini=-80)
R("madera/crujido", "Madera que cruje (parquet): puerta vieja, peso que se apoya", ["madera", "crujido", "parquet"], [todo(3051), todo(3052)], nivel=-22, ancla="pico")
R("madera/mazo_doble", "Dos y tres golpes de mazo: orden, sentencia, se acabó", ["mazo", "madera", "golpes", "remate"], [todo(1589), todo(1590)], nivel=-19)
R("golpes/tambor", "Golpe de mano en el borde de un tambor: acento seco con tono", ["tambor", "golpe", "acento", "mano"], [auto(561, 4, dur=(380, 500), nivel=(-4, 0))], nivel=-18, hp=40)
R("movimiento/barrer", "Escoba que barre: limpiar, quitar, pasar página", ["barrer", "escoba", "limpiar", "quitar"], [auto(24, 3, dur=(600, 1000), nivel=(-8, 0))], nivel=-23, ancla="pico")
R("movimiento/cepillo", "Cepillo que pasa: pulir, limpiar un detalle", ["cepillo", "pulir", "limpiar"], [auto(1961, 3, dur=(900, 1300), nivel=(-8, 0), aislado_ms=-10, despues_ms=-10)], nivel=-24, ancla="pico", limpiar=0.8)
R("movimiento/cuerda", "Cuerda que corre: tirar, arrastrar, deslizar con roce", ["cuerda", "arrastrar", "tirar", "roce"], [todo(1818), todo(1819), todo(3421)], nivel=-22, ancla="pico", limpiar=0.6)
R("tela/cortina", "Cortina o lona que se corre", ["cortina", "tela", "correr", "abrir"], [auto(399, 3, dur=(450, 800), nivel=(-12, 0), aislado_ms=-10, despues_ms=-10)], nivel=-23, ancla="pico")
R("pasos/grava", "Paso sobre grava", ["paso", "grava", "caminar"], [auto(1117, 4, dur=(700, 1050), nivel=(-8, 0), aislado_ms=-10, despues_ms=-10)], nivel=-22, ancla="pico", limpiar=0.6)


# ═════════ Sonidos con tono: instrumentos reales (VSCO 2 CE, CC0) en vez de síntesis ═════════
import mezclas as M
_V = dict(_origen="instrumento real muestreado (CC0), tocado y editado")
CAMBIA("interfaz/notificacion", [
    mezcla(M.frase_real, ["vsco2"], semilla=51, inst="marimba", notas=("E5", "A5"), sep=0.095, dur=0.42, **_V),
    mezcla(M.frase_real, ["vsco2"], semilla=52, inst="glock", notas=("G5", "C6"), sep=0.085, dur=0.5, lp_hz=9000, vel=0.6, **_V),
    mezcla(M.frase_real, ["vsco2"], semilla=53, inst="arpa", notas=("D5", "A5"), sep=0.11, dur=0.55, **_V),
    mezcla(M.frase_real, ["vsco2"], semilla=54, inst="marimba", notas=("B5",), dur=0.45, **_V)], nivel=-20,
    uso="Aviso: llega un mensaje o una notificación (dos notas de marimba, glockenspiel o arpa reales)")
CAMBIA("interfaz/exito", [
    mezcla(M.frase_real, ["vsco2"], semilla=61, inst="marimba", notas=("C5", "E5", "G5"), sep=0.075, dur=0.45, sube=0.06, **_V),
    mezcla(M.frase_real, ["vsco2"], semilla=62, inst="glock", notas=("D5", "A5", "D6"), sep=0.08, dur=0.55, lp_hz=9000, vel=0.6, sube=0.05, **_V),
    mezcla(M.frase_real, ["vsco2"], semilla=63, inst="arpa", notas=("C5", "G5", "C6", "E6"), sep=0.062, dur=0.6, sube=0.05, **_V)], nivel=-20,
    uso="Éxito: tarea terminada, listo, guardado (tres o cuatro notas reales que suben)")
CAMBIA("interfaz/error", [
    mezcla(M.frase_real, ["vsco2"], semilla=71, inst="marimba", notas=("Eb4", "Bb3"), sep=0.13, dur=0.22, **_V),
    mezcla(M.frase_real, ["vsco2"], semilla=72, inst="marimba", notas=("Db4", "Db4"), sep=0.12, dur=0.16, **_V),
    mezcla(M.frase_real, ["vsco2"], semilla=73, inst="arpa", notas=("F#3", "C3"), sep=0.11, dur=0.24, lp_hz=3500, **_V)], nivel=-20,
    uso="Error: algo no se pudo (dos notas graves y apagadas de marimba o arpa, sin zumbido)")
CAMBIA("interfaz/burbuja", [mezcla(M.burbujas, [1074], semilla=21, cuantas=2), mezcla(M.burbujas, [1074], semilla=22, cuantas=2, sep=0.09, sube=3.0),
                            mezcla(M.burbujas, [1074], semilla=23, cuantas=3), mezcla(M.burbujas, [1074], semilla=24, cuantas=3, sep=0.055, sube=1.5)], nivel=-22,
       uso="Dos o tres burbujas reales seguidas que suben de tono: algo se llena, aparece un globo de texto")
CAMBIA("interfaz/clic", cola_db=-44.0)
CAMBIA("objetos/corcho", [ev(211, 1), ev(648, 0), todo(878)])
CAMBIA("objetos/destapar", [tiempo(1932, 0.37, 1.05), auto(1392, 3, dur=(250, 330), nivel=(-6, 0))])

_M = dict(_origen="grabaciones CC0 mezcladas")
_MS = dict(_origen="grabaciones CC0 mezcladas con aire sintetizado")
R("dinero/caja_registradora", "Caja registradora: timbre, cajón y monedas. Venta, cobro, precio", ["caja", "venta", "dinero", "cobro"],
  [mezcla(M.caja_registradora, [479, 1499, 193], semilla=1, **_M), mezcla(M.caja_registradora, [2531, 1499, 193], semilla=2, campana=2531, **_M),
   mezcla(M.caja_registradora, [2844, 1499, 193], semilla=3, campana=2844, **_M)], nivel=-21)
R("objetos/cinta_metrica", "Cinta métrica: la lámina sale con su tableteo; medir, tomar una medida", ["cinta métrica", "medir", "medida", "metro"],
  [mezcla(M.cinta_metrica, [443], semilla=1, largo=5, cierre=False, **_M), mezcla(M.cinta_metrica, [443], semilla=2, largo=7, cierre=False, **_M)], nivel=-24)
R("objetos/cinta_metrica_cierre", "Cinta métrica que se recoge de golpe y pega en la carcasa", ["cinta métrica", "recoger", "cerrar", "golpe"],
  [mezcla(M.cinta_metrica, [443, 9], semilla=3, **_MS), mezcla(M.cinta_metrica, [443, 9], semilla=4, **_MS)], nivel=-22)
R("oficina/sello", "Sello de goma: aprobado, hecho, marca oficial", ["sello", "aprobado", "golpe", "marca"],
  [mezcla(M.sello, [1025, 576, 1580], semilla=1, **_M), mezcla(M.sello, [1025, 576, 1580], semilla=2, **_M), mezcla(M.sello, [1025, 576, 1580], semilla=3, **_M)], nivel=-17)
R("movimiento/arrastrar_soltar", "Arrastrar y soltar completo: agarra, mueve con roce y suelta", ["arrastrar", "soltar", "mover", "interfaz"],
  [mezcla(M.arrastrar_soltar, [29, 1818, 1204], semilla=1, **_M), mezcla(M.arrastrar_soltar, [29, 1819, 1204], semilla=2, **_M), mezcla(M.arrastrar_soltar, [29, 1818, 1204], semilla=3, **_M)], nivel=-21)
R("movimiento/arrastrar", "Arrastrar: clic de agarre y roce mientras se mueve", ["arrastrar", "mover", "roce"],
  [mezcla(M.arrastrar_soltar, [29, 1818], semilla=11, solo="arrastrar", **_M), mezcla(M.arrastrar_soltar, [29, 1819], semilla=12, solo="arrastrar", **_M)], nivel=-24)
R("movimiento/soltar", "Soltar: golpe corto y redondo al dejar algo en su sitio", ["soltar", "dejar", "encajar", "posar"],
  [mezcla(M.arrastrar_soltar, [1204], semilla=21, solo="soltar", **_M), mezcla(M.arrastrar_soltar, [1204], semilla=22, solo="soltar", **_M), mezcla(M.arrastrar_soltar, [1204], semilla=23, solo="soltar", **_M)], nivel=-20)
R("interfaz/abrir", "Abrir un panel, una ventana o un menú: aire que sube y pop", ["abrir", "panel", "ventana", "menú"],
  [mezcla(M.abrir, [1038], semilla=1, **_MS), mezcla(M.abrir, [1038], semilla=2, **_MS), mezcla(M.abrir, [1038], semilla=3, **_MS)], nivel=-21, ancla="pico")
R("interfaz/cerrar", "Cerrar un panel o una ventana: aire que baja y golpe blando", ["cerrar", "panel", "ventana", "menú"],
  [mezcla(M.abrir, [576], semilla=11, cerrar=True, **_MS), mezcla(M.abrir, [576], semilla=12, cerrar=True, **_MS), mezcla(M.abrir, [576], semilla=13, cerrar=True, **_MS)], nivel=-21, ancla="pico")
R("raton/rueda", "Rueda del ratón: scroll corto o largo", ["scroll", "rueda", "ratón", "desplazar"],
  [mezcla(M.rueda, [2655], semilla=1, pasos=4, **_M), mezcla(M.rueda, [2655], semilla=2, pasos=6, **_M), mezcla(M.rueda, [2655], semilla=3, pasos=9, **_M), mezcla(M.rueda, [2655], semilla=4, pasos=13, **_M)], nivel=-28, ancla="cero")
R("cinta/glitch", "Glitch suave hecho con cinta real: salto, error leve, cambio brusco sin sonar digital", ["glitch", "salto", "error", "corte"],
  [mezcla(M.glitch_real, [2156], semilla=1, **_M), mezcla(M.glitch_real, [2154], semilla=2, num=2154, dur=0.26, **_M), mezcla(M.glitch_real, [2155], semilla=3, num=2155, dur=0.4, **_M)], nivel=-23, ancla="cero")
R("movimiento/zoom_entra", "Zoom que se acerca: soplido real que crece y se abre", ["zoom", "acercar", "entra", "cámara"],
  [mezcla(M.zoom, [747], semilla=1, **_MS), mezcla(M.zoom, [747], semilla=2, dur=0.42, **_MS), mezcla(M.zoom, [747], semilla=3, dur=0.26, **_MS)], nivel=-21, ancla="pico", corte_adrede=True)
R("movimiento/zoom_sale", "Zoom que se aleja: soplido real que se apaga hacia lo grave", ["zoom", "alejar", "sale", "cámara"],
  [mezcla(M.zoom, [747], semilla=11, entra=False, **_MS), mezcla(M.zoom, [747], semilla=12, entra=False, dur=0.42, **_MS), mezcla(M.zoom, [747], semilla=13, entra=False, dur=0.26, **_MS)], nivel=-21)
R("objetos/resorte", "Resorte diseñado: rebote elástico, algo que salta o vibra", ["resorte", "rebote", "elástico", "salta"],
  [sint("resorte", semilla=1), sint("resorte", semilla=2, f=240, vibra=21, dur=0.45), sint("resorte", semilla=3, f=150, vibra=13, dur=0.7, t60=0.5)], nivel=-21)
R("cinta/adelantar", "Cinta que corre hacia delante (diseñada): avanzar rápido, saltar un tramo", ["adelantar", "cinta", "rápido", "avanzar"],
  [sint("cinta", semilla=1, dur=0.6), sint("cinta", semilla=2, dur=0.9, f=(600, 3800))], nivel=-23, ancla="cero", corte_adrede=True)

R("fuego/fogata_larga", "Fogata: seis segundos de fuego para sostener una escena", ["fuego", "fogata", "chisporroteo", "fondo"],
  [mezcla(M_fogata, [2857, 1340], semilla=4, t0=8.0, dur=6.0), mezcla(M_fogata, [2857, 1340], semilla=5, t0=24.0, dur=6.0)], nivel=-22, ancla="cero", corte_adrede=True, cola_db=-70)
R("fuego/llamarada", "Algo se prende: fósforo y llama que sube de golpe", ["fuego", "prender", "llama", "encender"],
  [mezcla(M_llamarada, [1340, 4], semilla=1, _origen="grabaciones CC0 mezcladas con aire sintetizado"), mezcla(M_llamarada, [1340, 4], semilla=2, dur=1.0, _origen="grabaciones CC0 mezcladas con aire sintetizado"),
   mezcla(M_llamarada, [1340], semilla=3, dur=1.6, con_fosforo=False, _origen="grabaciones CC0 mezcladas con aire sintetizado")], nivel=-20, corte_adrede=True)
R("cocina/crujido", "Mordisco o corte crujiente y jugoso (zanahoria cruda): fruta, verdura, algo fresco que se parte", ["crujido", "fruta", "morder", "fresco"],
  [todo(1598), todo(1599), todo(1600)], nivel=-21, limpiar=0.8)
