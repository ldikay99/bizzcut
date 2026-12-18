# Estilo explicador-tarjetas

**Qué es:** una persona explica algo a cámara y, encima de ella, cada idea se vuelve una tarjeta viva sobre papel cuadriculado. Una mascota pixel acompaña lo que se dice y reacciona. Cierra con una palabra para comentar.

**De dónde salió:** de replicar, cuadro por cuadro, un reel vertical que presenta una herramienta. La réplica está en `proyectos/skydive-estilo/`; es solo la muestra. **Aquí se guardan las ideas, no ese formato.** El tema, el orden, las tarjetas, la duración y la mascota se adaptan a quien graba.

**Código:** `kit/estilos/explicador-tarjetas/` (`explicador.css`, `explicador.js`, `plantilla.html`, `referencia.jpg`). Skill: `reel-explicador`.

---

## 1. Cuándo sirve y cuándo no
| Sirve | No sirve |
|---|---|
| Alguien explica una herramienta, un truco, un proceso o su servicio en 20 a 60 s | No hay nada que mostrar: solo opinión o emoción (mejor `reel-promo` o `editorial-suizo`) |
| Noticia o lanzamiento: «salió X y hace Y» | Marcas de lujo o tono solemne: la mascota y el papel le quitan peso |
| Comparar antes y después, gratis contra de pago, a mano contra automático | Producto físico que se antoja: mejor `objeto-3d` o foto real |
| Pasos: «activas esto, pasa esto, te llega esto» | La pantalla real ya se entiende sola: mejor `interfaz-ampliada` |

## 2. Las ideas que lo hacen funcionar
1. **Persona abajo, idea arriba.** La cara da confianza; la tarjeta da claridad. Nunca compiten: la persona va en un recuadro en el tercio de abajo (con la cabeza saliendo del marco si se puede recortar) y las tarjetas viven entre y 130 y 930.
2. **Cada frase cambia algo.** Lo que se nombra aparece en ese momento: un clic, un interruptor que se prende, un check, un precio que se resalta, un ícono que crece. Dentro de una escena hay un cambio cada 0,3–0,7 s; la escena entera dura de 1,3 a 4 s.
3. **Nada entra con fundido.** Crece con rebote, se revela de izquierda a derecha, se desliza, se endereza desde una inclinación 3D o ya está al corte. Al cortar, el lienzo da un punch-in pequeño (1,05 → 1) y sigue acercándose despacio.
4. **Las tarjetas parecen interfaz de verdad.** Botones, filas, interruptores, calendarios, ventanas: la forma de un producto real, con su logo oficial cuando existe. Nada de cajas genéricas con texto.
5. **La mascota dice cómo se siente la frase.** Su accesorio y su cara cambian con el tono: resaltador para «mira esto», gafas para «está buenísimo», moneda para precio, lentes y libro para «te explico», casco y martillo para «manos a la obra», cara feliz al final. Está siempre viva (flota, se ladea, parpadea) y nunca tapa títulos ni datos.
6. **Subtítulo píldora de 1 a 4 palabras.** Uno a la vez, con pop. Si la persona está en recuadro, va justo encima de ella; si está a pantalla completa, a la altura del pecho.
7. **Cierre con una palabra para comentar.** «Comenta» a brocha y la palabra en amarillo, sobre la persona a pantalla completa.

## 3. Cómo se adapta a cada persona
La estructura es una guía: gancho (qué es) → el problema o el precio → la solución → cómo funciona → con qué funciona → llamada. Se quitan, se repiten o se reordenan bloques según lo que diga la toma.

| Quien graba | Tarjetas que tendría | Mascota |
|---|---|---|
| Quien enseña herramientas o IA (la muestra) | La app, el plan y su precio, el repo, el interruptor, la barra de voz, el calendario | La de la muestra |
| Nutricionista o entrenador | El plato con sus porciones, la lista de la compra con checks, la tabla de la semana | Su color de marca; taza, lupa |
| Inmobiliaria | La ficha de la propiedad, el mapa con el pin, la visita agendada | Casco para «remodelada», moneda para precio |
| Negocio local (café, barbería, clínica) | El chat que responde, la reserva confirmada, la reseña real con estrellas | Su mascota propia si la tiene |
| Curso o mentoría | Módulos que se marcan, el antes y después del alumno (real y con permiso), el certificado | Lentes y libro; corona al logro |
| Agencia o freelancer | El proceso en 3 tarjetas, la automatización que se prende, el reporte | Resaltador, cohete |

**La mascota es opcional y cambiable:**
- `EX.colores({ color, luz, sombra })` la recolorea.
- `EX.ACC.nombre = '<g>…</g>'` le agrega un accesorio. Se dibuja en coordenadas del cuerpo: 0 a 11 de ancho, 0 a 7,85 de alto, contorno negro `#1d0e09`.
- Si la marca tiene mascota propia, se pone en `#ex-mascota` y se conserva la vida: flotar, ladearse y parpadear.
- Si no se quiere mascota, no se llama `ex.masc`.

**El color:** `--ex-acento` es el color de la marca. El papel crema, la tinta casi negra y el amarillo del resaltado se quedan: son la firma.

## 4. Medidas (sobre 1080×1920)
| Elemento | Dónde | Detalle |
|---|---|---|
| Título | top 112–150, centrado | Inter 790, 88–98 px, −0,045 em, una línea |
| Tarjetas | entre y 260 y 930 (con persona en recuadro); hasta 1200 sin persona | radio 34–44 px, sombra cálida suave |
| Recuadro de la persona | x 109, y 1305, 862×700, borde 5 px `#2b2b2b` | crece desde su esquina de abajo a la izquierda en 0,42 s |
| Subtítulo | top 965 con recuadro; 1286 a pantalla completa | Poppins 600, 62 px, píldora `#1d1d1d` |
| Mascota | encima del borde de una tarjeta, al lado del título, nunca encima | 295×192 px; `ex.masc(t, x, y)` con x, y = dónde pisa |
| Llamada | «Comenta» en top 1196 y la palabra en top 1337 | Brocha 112 px blanca; Inter 850 sobre amarillo |

**Colores:** papel `#f5f3ed`, cuadrícula `#e4e2dc` cada 72 px, tinta `#141414`, resaltado `#f8d84a`, check `#1b8a4f`, mascota `#da7455`.

**Letras:** Inter (títulos y tarjetas), Poppins 600 (subtítulos) y Caveat Brush (frases a mano). Todas SIL OFL y dentro del estilo.

## 5. Movimientos (`explicador.js`)
| Ayudante | Para qué |
|---|---|
| `ex.escenas(ESC, { lentas })` | Cortes secos con punch-in; las «lentas» solo se acercan |
| `ex.persona({ partida, completa })` | Recuadro abajo, pantalla completa o nada (solo gráficos) |
| `ex.subtitulos(SUBS, fin)` | Las píldoras, con la altura según dónde esté la persona |
| `ex.pop`, `ex.revela`, `ex.marca`, `ex.sube`, `ex.endereza` | Entradas sin fundido |
| `ex.empuja(sale, entra, t)` | Una tarjeta saca a la otra de lado, con desenfoque de movimiento |
| `ex.cur`, `ex.ponCursor`, `ex.clic`, `ex.fuera` | Cursor en arco, clic con onda |
| `ex.teclea`, `ex.interruptor` | Texto que se escribe, interruptor que se prende con estirón |
| `ex.masc`, `ex.salta`, `ex.nomasc` | La mascota cae, se aplasta, cambia de cara y de accesorio, salta de un sitio a otro |
| `ex.cta(t, 'PALABRA')` | El cierre |
| `ex.cerrar(fin)` | **Siempre al final:** la vida de la mascota y la duración |

**Ritmo de la muestra:**
- 10 escenas en 28 s.
- Un subtítulo cada ~0,45 s.
- Un cambio visible cada 0,3–0,7 s.

## 6. Cómo se hace
1. **La toma primero.** Transcribe con tiempos por palabra (`kit/herramientas/transcribir.py`). Los bloques de subtítulos y cada cambio salen de esos tiempos.
2. **Guion visual por frase** (texto, en la consola): qué tarjeta, qué cambia en qué palabra, dónde va la persona y qué siente la mascota. Muéstralo antes de construir.
3. **Arma la pieza:**
   - copia `kit/estilos/explicador-tarjetas/plantilla.html` a `proyectos/<p>/` y ajusta las rutas (`../../kit/estilos/…`);
   - cambia escenas, tiempos y tarjetas;
   - usa logos oficiales (simple-icons u oficiales) en vez de dibujarlos.
4. **Revisa por fotos:** `node kit/herramientas/render.js proyectos/<p> pieza.html - --fotos 0.5,1.2,… --carpeta /tmp/x`. Mira una hoja cada 0,2 s antes de dar algo por bueno (sección 7).
5. **Exporta y suma el sonido:**
   - versión sin guías: `sed 's/<html lang="es">/<html lang="es" class="final">/' pieza.html > pieza_final.html`;
   - efectos con `kit/herramientas/sonido.py` y un `sonido.json` (la muestra trae el suyo): whoosh en los empujes, clic en los clics, pop en lo que crece, interruptor, teclado al teclear, burbuja en los checks;
   - un solo video final.
6. **La persona:**
   - el hueco queda con el papel. La toma se monta en el recuadro con el mismo crecimiento desde la esquina, o a pantalla completa en los tramos `completa`;
   - para que la cabeza salga del marco hace falta la persona recortada (reel-studio, `docs/05-reel-studio.md`).

## 7. Errores que ya pasaron (revísalos siempre)
**La mascota:**
- **Tapa títulos o datos.** Revisa cada escena en una foto donde ya esté posada.
- **Se ve tiesa, «a 1 fps» al lado de lo que se mueve.** Por eso existe `ex.cerrar`: no la quites.

**Textos y tarjetas:**
- **Se salen, o una fila asoma cortada en el borde de una tarjeta.** Mide el alto que se ve después del zoom.
- **Dos textos encimados durante un empuje lateral.** Las dos escenas deben compartir el mismo acercamiento.

**GSAP y visibilidad:**
- **`visibility: visible` dentro de un padre oculto lo muestra igual.** Usa `autoAlpha` (`ex.pop` ya lo hace).
- **Un `fromTo` se pinta antes de tiempo.** Pasa `immediateRender: false` o usa `autoAlpha` 0 hasta su momento.
- **Lo que se crea con `innerHTML` después de armar la línea de tiempo no se puede animar por selector.** Créalo antes.

**Origen del material:**
- **No recortes imágenes del video que te sirve de referencia.** Todo se construye en código, con logos oficiales.
