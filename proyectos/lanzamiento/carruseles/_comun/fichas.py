#!/usr/bin/env python3
"""Genera lo que se le envía a quien comenta: una hoja 1080 de ancho (imagen para mandar por mensaje) y su texto.
   python3 _comun/fichas.py  → <carrusel>/lo_que_se_envia/<nombre>.html, .md  (las .jpg se sacan con rapido.mjs)"""
import os, html, json
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# fila: (titulo, detalle, renglones_en_blanco, casilla)
F = {
'01_pagina_jabon': dict(n='lista_pagina_de_producto', alto=1560, f='#DDEFE6', t='#0F3B2E', a='#FF6A2B', ft='dm-sans', fb='dm-sans', pt=700,
  tit='Revisa tu página en 6 puntos', intro='Ábrela en el celular, como la ve tu cliente. Marca solo lo que se cumple sin dudar.',
  sec=[('', [('El nombre dice qué es y para quién','Si es NO: agrégale el ingrediente o el uso y la persona. «Jabón de avena para piel seca».',0,1),
   ('La primera foto es el producto solo, con luz','Si es NO: junto a una ventana, sobre algo claro, sin bolsa ni envoltura.',0,1),
   ('Se ve el precio, y cuándo llega','Si es NO: ponlos junto al nombre. Cada pregunta obligada es alguien que se va.',0,1),
   ('Hay tres cosas que se pueden comprobar','Si es NO: cambia cada adjetivo por un dato: cuánto dura, qué trae, qué no trae.',0,1),
   ('Responde las tres dudas de siempre','Si es NO: abre tus mensajes y copia las tres preguntas que más se repiten.',0,1),
   ('Hay un solo botón y dice qué pasa','Si es NO: deja uno, grande, con un verbo: «Agregar al carrito».',0,1)])],
  pie='¿Menos de 4 marcas? Empieza por la primera que falta: van en orden.'),
'02_anuncio_desarmado': dict(n='ficha_del_anuncio', alto=1700, f='#1747D1', t='#FFFFFF', a='#FFD84A', ft='space-grotesk', fb='space-grotesk', pt=700,
  tit='La ficha de las seis piezas', intro='Una línea por pieza. Si quitas una y el anuncio queda igual, sobraba.',
  sec=[('', [('1 · Gancho','Un momento del día de tu cliente, en forma de pregunta.',1,0),('2 · Imagen','Tu producto solo, grande, sobre fondo limpio. ¿Cuál foto?',1,0),
   ('3 · Promesa','Un beneficio + un número que se pueda medir.',1,0),('4 · Garantía','Qué haces si no queda conforme. O una reseña real.',1,0),
   ('5 · Objeción','Lo último que te preguntan antes de pagar, ya respondido.',1,0),('6 · Acción','Un verbo + lo que pasa después.',1,0)])],
  pie='No van: logo gigante, cinco beneficios, «somos los mejores», tres botones.'),
'03_foto_cafe': dict(n='lista_para_fotografiar', alto=2100, f='#F6EBD9', t='#3A2114', a='#C4633A', ft='fraunces', fb='fraunces', pt=900, pb=600,
  tit='Una ventana y una cartulina', intro='Tenla abierta mientras fotografías. Solo necesitas el celular.',
  sec=[('EL MONTAJE', [('Ventana a un lado del producto','Luz de día, sin sol directo. Si entra sol, cuelga una cortina o una sábana blanca.',0,1),('Cartulina blanca al otro lado','Pegada al producto, fuera del encuadre. Aclara el lado oscuro.',0,1),('Luz del techo apagada','Mezclada con la de la ventana, tiñe todo de amarillo.',0,1)]),
   ('EL CELULAR', [('Lente 1x o 2x, a la altura del producto','Nunca el gran angular: deforma. Acércate caminando.',0,1),('Toca el producto para enfocar y baja un poco el brillo','Que lo blanco no se queme.',0,1)]),
   ('LAS CINCO TOMAS, EN ESTE ORDEN', [('1 · De frente','Solo, derecho, con aire alrededor.',0,1),('2 · El detalle','Textura, cierre, etiqueta.',0,1),('3 · La escala','Junto a algo que todos conocen.',0,1),('4 · En uso','Lo que pasa después de comprar.',0,1),('5 · Lo que llega','La caja abierta, como la recibe tu cliente.',0,1)])],
  pie='Haz las cinco de una sola vez: la misma luz en todas hace que se vean de la misma marca.'),
'04_una_linea': dict(n='plantilla_una_linea', alto=2690, f='#2C4A3E', t='#F4F1E8', a='#FFE27A', ft='caveat', fb='patrick-hand', pt=700, esc=1.0,
  tit='Di lo que vendes en una línea', intro='Responde las tres preguntas y júntalas.',
  sec=[('LAS TRES PREGUNTAS', [('¿Para quién, exactamente?','No «clientes»: una persona en una situación.',1,0),('¿Qué le quitas de encima?','Lo que pasa después de pagarte, no lo que haces tú.',1,0),('¿Cómo se comprueba?','Un número, un plazo o una garantía.',1,0)]),
   ('TU LÍNEA', [('[resultado que se comprueba], para que [lo que se quita de encima] [quién, en su situación].','',2,0)]),
   ('OCHO EJEMPLOS', [('Taller de bicis','Lista el mismo día, para que no te quedes a pie si vas al trabajo en bici.',0,0),('Panadería','Pan caliente a las 6:30, para que desayunes bien aunque salgas temprano.',0,0),('Contadora','Tu declaración lista en 48 horas, para que no juntes ni un papel.',0,0),
    ('Peluquería','Corte sin espera con turno por mensaje, para que no pierdas tu hora de almuerzo.',0,0),('Clases de inglés','Tu primera reunión en inglés en 8 semanas, aunque hoy te dé pánico hablar.',0,0),('Veterinaria a domicilio','La vacuna en tu sala en 20 minutos, para que tu gato no viaje asustado.',0,0),
    ('Fotógrafa de producto','Diez fotos de tu producto en 3 días, para que abras la tienda esta semana.',0,0),('Tienda de plantas','Plantas que aguantan poca luz, con riego anotado, para quien nunca ha tenido una.',0,0)])],
  pie='Prueba final: ¿tu competencia podría decir lo mismo sin mentir? Entonces todavía no es tuya.'),
'05_siete_dias': dict(n='calendario_de_lanzamiento', alto=2190, f='#F1E7D2', t='#2E2A22', a='#D4452A', ft='shrikhand', fb='lora', pt=400, pb=500,
  tit='Ocho días para lanzar', intro='Escribe en cada renglón tu versión. Cuenta hacia atrás desde el día 7: ese es el día en que sale.',
  sec=[('', [('Día 1 · Muestra el proceso, no el producto','Algo a medio hacer y una fecha.',1,0),('Día 2 · Pregunta algo que de verdad vayas a decidir','Dos opciones, no más.',1,0),('Día 3 · Abre una lista con cupo real','Di cuántos hay y por qué son esos.',1,0),('Día 4 · Cuenta cómo se hace','El paso que más tiempo o cuidado lleva.',1,0),
   ('Día 5 · Dalo a probar a tus clientes de siempre','Anota lo que digan, con sus palabras.',1,0),('Día 6 · Da la hora exacta y cómo pedirlo','En una sola línea.',1,0),('Día 7 · Publica el producto','Con las frases del día 5.',1,0),('Día 8 · Cuenta cómo te fue y abre la lista siguiente','Con la verdad, también si sobró.',1,0)])],
  pie='Si solo tienes tres días: haz el 1, el 6 y el 7.'),
'06_test_5_segundos': dict(n='hoja_del_test', alto=1720, f='#FFFFFF', t='#111111', a='#2B4BFF', ft='unbounded', fb='dm-sans', pt=700, esc=.86,
  tit='El test de los 5 segundos', intro='Muéstrale tu página, perfil o empaque cinco segundos a alguien que no te conozca. Tápalo y pregunta: «¿qué vendo y para quién?». Después marca.',
  sec=[('', [('¿Dice qué es, con palabras de cliente?','La palabra que usaría al contárselo a un amigo.',0,1),('¿Se nota para quién es?','«Para todos» no cuenta.',0,1),('¿Promete un resultado, no una función?','Lo que gana quien compra.',0,1),('¿Hay algo que se pueda comprobar?','Un número, un plazo o una garantía.',0,1),('¿Se ve el producto de verdad?','Una imagen que no le sirva a otro negocio.',0,1),('¿Hay un solo paso siguiente?','Un botón, un verbo.',0,1)]),
   ('TU PUNTAJE', [('6 marcas','No toques el mensaje. Ahora sí vale la pena pagar para que lo vea más gente.',0,0),('4 o 5','Arregla solo la primera que falta: van en orden de importancia.',0,0),('3 o menos','No pagues publicidad todavía. Reescribe la primera pantalla desde la pregunta 1.',0,0)])],
  pie='Repítelo con otra persona después de cada cambio. Dos personas distintas valen más que diez opiniones tuyas.'),
'07_descripcion_corregida': dict(n='doce_frases_y_su_reemplazo', alto=2260, f='#EEE8DA', t='#16130F', a='#C8102E', ft='playfair-display', fb='courier-prime', pt=900, pb=400,
  tit='Doce frases gastadas', intro='Arriba, la frase que sobra. Debajo, qué poner en su lugar.',
  sec=[('', [('«100 % natural»','Di qué no tiene: «sin azúcar añadida ni jarabes».',0,0),('«De la mejor calidad»','Un detalle del proceso que solo tú conoces.',0,0),('«Ideal para toda la familia»','Un momento concreto de uso.',0,0),('«Envíos a todo el país»','En cuántos días llega y cómo va protegido.',0,0),('«Precio accesible»','Cuánto rinde: por porción, por uso o por día.',0,0),('«¡No te lo pierdas!»','Cuántos quedan o hasta cuándo, solo si es verdad.',0,0),
   ('«Atención personalizada»','Quién responde y en cuánto tiempo.',0,0),('«Somos líderes»','Cuántos años llevas haciendo solo esto.',0,0),('«Hecho con amor»','Qué parte se hace a mano.',0,0),('«Calidad garantizada»','Qué pasa exactamente si llega mal.',0,0),('«Para todos los gustos»','Cuántas opciones hay y en qué se diferencian.',0,0),('«Resultados increíbles»','Una foto del antes y el después, o una medida.',0,0)]),
   ('LA PRUEBA DEL TACHADO', [('Copia tu descripción y tacha toda frase que otra marca podría poner sin mentir.','Lo que queda es tu descripción.',0,0)])],
  pie='Si después de tachar no queda nada, empieza por contar cómo lo haces.'),
'08_empaque': dict(n='hoja_para_elegir_empaque', alto=1790, f='#FBF3E7', t='#45203F', a='#EE7B45', ft='nunito', fb='nunito', pt=900, pb=600,
  tit='Elige el empaque de tu producto', intro='Primero las tres preguntas. Después, las cuatro pruebas con el empaque en la mano.',
  sec=[('TRES PREGUNTAS', [('¿Dónde lo ven por primera vez?','Mesa de feria · pantalla · repisa de una tienda ajena.',1,0),('¿Lo compran para sí o para regalar?','El regalo necesita verse terminado; lo propio, honesto.',1,0),('¿Qué pasa con el empaque después?','Si se bota, gasta poco. Si se queda, que lleve tu nombre.',1,0)]),
   ('CUATRO PRUEBAS', [('El nombre se lee a dos pasos','Déjalo en una mesa y aléjate.',0,1),('Dice qué hay adentro sin abrirlo','Variedad, tamaño o cantidad.',0,1),('Una sola cosa destaca','Si todo resalta, nada resalta.',0,1),('Algo pasa al abrirlo','Una tarjeta, un olor, una frase.',0,1)])],
  pie='Bolsa y sello si vendes cara a cara. Caja si te compran para regalar. Lata o frasco si se va a quedar a la vista.'),
'09_pedir_un_reel': dict(n='plantilla_del_pedido', alto=1800, f='#5B3BFF', t='#FFFFFF', a='#FFD60A', ft='jakarta', fb='inter', pt=800, pb=600, ws='.16em',
  tit='El pedido de un reel, en cinco líneas', intro='Para tu editor, para quien te ayude o para una IA. Llena los renglones y envíalo junto con tus tomas.',
  sec=[('', [('1 · Es para ___. Quiero que ___.','A quién le hablas y qué debe hacer al terminar de verlo.',1,0),('2 · Formato y duración','Reel vertical de 30 segundos, por ejemplo.',1,0),('3 · Abre con esta frase','Los dos primeros segundos los decides tú.',1,0),('4 · Quita esto','Silencios, muletillas, tomas repetidas.',1,0),('5 · Que se vea así','Un detalle concreto, no «moderno».',1,0),('+ Cierra con una sola acción','«Comenta ___», «Escríbeme», «Pide el tuyo».',1,0)])],
  pie='Ejemplo: «Es para dueños de cafeterías; quiero que me escriban. Reel vertical, 30 s. Abre con “el error que tiene tu carta”. Quita silencios y muletillas. Subtítulos grandes con una palabra resaltada. Cierra con “Comenta CARTA”.»'),
'10_guion_30s': dict(n='guion_en_blanco', alto=2110, f='#FFD400', t='#111111', a='#111111', ft='bebas-neue', fb='courier-prime', pt=400, esc=1.15,
  tit='30 segundos, 6 tomas', intro='Vertical. Algo cambia cada 3 segundos: otro plano, un movimiento o un texto. Tiene que entenderse sin sonido.',
  sec=[('', [('Toma 1 · 0–3 s · El problema (sin tu producto)','Qué se ve / texto en pantalla:',2,0),('Toma 2 · 3–7 s · El producto entero','Fondo / texto que entra a mitad de toma:',2,0),('Toma 3 · 7–15 s · Tres detalles','Detalle 1, 2 y 3:',2,0),('Toma 4 · 15–22 s · En su lugar (dos planos)','Plano abierto / plano de cerca / texto en pantalla:',2,0),('Toma 5 · 22–27 s · La prueba','Qué demuestras / texto en pantalla:',2,0),('Toma 6 · 27–30 s · El cierre','La única acción:',1,0)])],
  pie='Graba cada toma dos veces y un par de segundos más larga de lo que dice aquí: al editar se agradece.'),
}
CSS = """*{box-sizing:border-box;margin:0;padding:0}html,body{width:1080px;height:%(alto)spx;overflow:hidden}
body{background:%(f)s;color:%(t)s;font-family:'%(fb)s';font-weight:%(pb)s;padding:86px 72px 0;position:relative}
h1{font:%(pt)s %(h1)spx/1 '%(ft)s';letter-spacing:-.01em;margin-bottom:22px}
h1,h2,.r b{word-spacing:%(ws)s}
.in{font-size:%(b)spx;line-height:1.25;margin-bottom:34px;opacity:.92}
h2{font:%(pt)s %(h2)spx/1 '%(ft)s';color:%(a)s;letter-spacing:.06em;margin:30px 0 16px;padding-top:22px;border-top:3px solid %(t)s}
.r{display:flex;gap:22px;margin-bottom:%(gap)spx;align-items:flex-start}
.c{flex:none;width:46px;height:46px;border:4px solid %(t)s;border-radius:9px;margin-top:4px}
.r b{display:block;font:%(pt)s %(rt)spx/1.12 '%(ft)s'}
.r span{display:block;font-size:%(b)spx;line-height:1.22;opacity:.9;margin-top:4px}
.l{height:%(lin)spx;border-bottom:3px solid %(t)s;opacity:.55}
.pie{position:absolute;left:72px;right:72px;bottom:70px;border-top:3px solid %(t)s;padding-top:20px;font-size:%(b)spx;line-height:1.25}
"""
for c, d in F.items():
    e = d.get('esc', 1); d.setdefault('pb', 400); d.setdefault('ws', 'normal')
    v = dict(d, h1=round(84*e), h2=round(36*e), b=round(32*e) if d['fb'] not in ('patrick-hand',) else 36, rt=round(40*e), gap=24, lin=62)
    o = [f"<!doctype html><html lang='es'><head><meta charset='utf-8'><link rel='stylesheet' href='../../_comun/base.css'><style>{CSS % v}</style></head><body>",
         f"<h1>{html.escape(d['tit'])}</h1><div class='in'>{html.escape(d['intro'])}</div>"]
    md = [f"# {d['tit']}", '', d['intro'], '']
    for st, filas in d['sec']:
        if st: o.append(f"<h2>{html.escape(st)}</h2>"); md += [f"## {st.capitalize()}", '']
        for t, det, lin, caja in filas:
            o.append("<div class='r'>" + ("<div class='c'></div>" if caja else '') + f"<div style='flex:1'><b>{html.escape(t)}</b>" + (f"<span>{html.escape(det)}</span>" if det else '') + ''.join("<div class='l'></div>" for _ in range(lin)) + "</div></div>")
            md.append(('- [ ] ' if caja else '- ') + f"**{t}**" + (f" {det}" if det else '') + ('  \n  ' + '  \n  '.join(['______________________________'] * lin) if lin else ''))
        md.append('')
    o.append(f"<div class='pie'>{html.escape(d['pie'])}</div></body></html>"); md += [d['pie'], '']
    dd = os.path.join(R, c, 'lo_que_se_envia'); os.makedirs(dd, exist_ok=True)
    open(os.path.join(dd, d['n'] + '.html'), 'w').write('\n'.join(o)); open(os.path.join(dd, d['n'] + '.md'), 'w').write('\n'.join(md))
    print(c, d['n'], d['alto'])
