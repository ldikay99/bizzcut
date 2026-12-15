# Informe · videos 01 a 05 («el dolor y el negocio»)

Carpeta: `/home/dikay/Documentos/bizzcut/proyectos/lanzamiento/videos/`

## Qué hay

Cinco videos verticales (1080×1920, 30 fps, H.264 High 4.0, BT.709), cada uno con su fuente, su partitura de efectos y su carpeta `salida/`:

| N.º | Carpeta | Dura | Palabra | Qué cuenta, a quién le importa y qué se lleva |
|---|---|---|---|---|
| 01 | `01_tiempo/` | 18,5 s | TIEMPO | La semana de un dueño ya está llena y «contenido» nunca cabe; al que no publica por falta de tiempo le muestra que lo único que tiene que caber es pedir y revisar. Recompensa: el bloque por fin encaja y del pedido caen tres piezas. |
| 02 | `02_hoy/` | 19 s | HOY | Pagaste una pieza y cada día llega otra excusa hasta que pasa tu lanzamiento; le duele a quien ya esperó a un proveedor. Recompensa: la hoja «HOY» con las piezas del lanzamiento pegadas. |
| 03 | `03_lista/` | 19 s | LISTA | «¿Qué publico hoy?» se responde con lo que el negocio ya tiene (lo que más te preguntan, cómo se hace, el error de siempre, la temporada); le sirve a quien se queda en blanco. Recompensa: cuatro ideas usables hoy, cada una con su ejemplo en grande. |
| 04 | `04_visible/` | 22 s | VISIBLE | Tienes 3 segundos para encontrar «tu producto» en un muro de palabras y casi nadie lo logra; le importa a quien tiene buen producto y nadie lo ve. Recompensa: ver cómo aparece con tres cambios (grande, un color, aire). |
| 05 | `05_pieza/` | 20 s | PIEZA | Una frase escrita en un chat se convierte en una pieza terminada, tres veces; le importa a quien cree que pedir contenido es complicado. Recompensa: el antes y el después a pantalla completa. |

En cada carpeta:

- `video.html` (fuente), `sonido.json` (partitura), `sfx.wav` y `mezcla.wav` (archivos de trabajo de mi mezcla; la final es del agente de sonido).
- `salida/video.mp4` (con efectos), `salida/video_con_musica.mp4`, `salida/video_sin_sonido.mp4`, `salida/portada.jpg` (1080×1920, compuesta aparte, no es un fotograma cualquiera), `salida/publicacion.md` (texto, llamada, etiquetas, texto alternativo, respuesta por mensaje y respuesta pública).
- `lo_que_se_envia/` con el archivo real que se promete en el video:
  - 01: `plan_pedir_y_revisar.md`
  - 02: `encargo_que_no_se_atrasa.md`
  - 03: `siete_ideas_para_publicar.md`
  - 04: `prueba_de_los_3_segundos.md`
  - 05: `diez_pedidos_para_copiar.md`
- `revision/hoja_zonas.jpg`: el video terminado, un fotograma por segundo, con las zonas de Instagram marcadas.
- `versiones/v1/`, `v2/`: las versiones anteriores completas, con una nota de por qué se cambiaron (`aprobada/` en 03 y 04 la puso el coordinador).

Compartido: `_comun/sonar.sh` (efectos + mezcla + medidas), `_comun/portada.sh`, `_comun/fuentes/` (con licencias) y `_comun/negocio/` (el negocio de ejemplo).

## Cinco estilos distintos

| | Fondo y paleta | Letra | Imagen | Movimiento | Estructura |
|---|---|---|---|---|---|
| 01 | verde lima, negro, magenta | Bungee + JetBrains Mono | bloques planos de videojuego | caídas a saltos y golpes | un juego que no se puede ganar, hasta que sí |
| 02 | coral, marino, mostaza, papel | Bowlby One + Gochi Hand | papel recortado, calendario de taco | 15 poses por segundo, como hecho a mano | cuenta de días |
| 03 | cuaderno cuadriculado y madera | Reenie Beanie + Caveat Brush | bolígrafo y marcador escribiendo | la cámara baja por la hoja | lista tachada y lista buena |
| 04 | azul cobalto, crema, rojo | Fraunces (serif) | solo tipografía | renglones que pasan como un feed | reto con cuenta atrás |
| 05 | lila claro, violeta, amarillo | Inter | interfaz de chat | burbujas y visor | antes y después, tres veces |

Ninguno usa texto 3D. Lo único con relieve son las piezas de ejemplo que aparecen dentro de los videos.

**Parecido que conviene mirar:** el video 09 (del otro agente) también usa bloques que caen. El mío es plano, lima y con letra Bungee; el suyo es isométrico y aguamarina. Si se publican seguidos pueden recordarse uno al otro: mejor separarlos en el calendario.

## El negocio de ejemplo: «Fresquito»

A pedido del coordinador, las piezas que se muestran ya no son publicidad de BizzCut. Inventé una paletería, «Fresquito», y fabriqué diez piezas con el taller del repo (`kit/estilos/objeto-3d`: relieve y luz calculados, tajadas, hojas, nieve):

- Fuente: `_comun/negocio/pieza.html`. Resultado: `_comun/negocio/piezas/*.jpg` (mandarina, promo, historia, portada2, reel, nuevo, verano, pasos, pregunta, error).
- Para rehacerlas: `node kit/estilos/objeto-3d/rapido.mjs --tam 1080x1920 --salida <carpeta> pieza.html#mandarina …`
- En el 05 cada pedido coincide con lo que sale: «Una imagen de mi paleta de mandarina», «Ahora la promo del 2×1 de este viernes», «¿Y la portada del reel?».
- En el 01 el pedido «Hazme la promo de esta semana» entrega la misma promo en imagen, historia y portada de reel.

Es un negocio inventado: no hay cliente, testimonio ni cifra detrás. Cada `publicacion.md` lo aclara.

## Qué comprobé y cómo

- **Formato:** `render.js` verificó cada video mudo (H.264 High 4.0, yuv420p, BT.709, número exacto de fotogramas). Con `ffprobe` confirmé lo mismo en los `video.mp4` y que la duración coincide.
- **Imagen:** hojas de fotos durante la construcción y, sobre el video terminado, `revisar.py --cada 1 --zonas`. Miré las hojas de los cinco y amplié los fotogramas dudosos.
- **Zonas seguras:** texto y piezas quedan fuera de los 220 px de arriba, los 350 de abajo y la franja derecha de la mitad inferior. Excepción menor: en el 03 el borde inferior de la foto pegada baja unos 40 px de la zona (es fondo de la pieza, no texto).
- **Portadas:** las cinco vistas juntas en una hoja; son claramente distintas.
- **Lo que se envía:** los cinco archivos existen, caben en uno o dos mensajes y sirven sin BizzCut.

### Sonido (no puedo oír: pendiente de tu oído)

Las partituras (`NN/sonido.json`) son mías y solo usan el banco `kit/sonidos/`. Siguen el criterio de IDEA v1: cada cosa suena a lo que es, el aviso cae un instante antes, el golpe grande va en el cambio y nada se repite seguido. La herramienta imprime el desfase de cada sonido contra su fotograma: los ataques caen en +0 ms salvo los que anticipan a propósito (soplidos, deslizamientos).

**La mezcla final y la versión con música las hizo el agente de sonido**, no yo. Medí lo que hoy está en `salida/video.mp4` (`ffmpeg ebur128`):

| Video | Sonidos en la partitura | Integrado | Rango (LRA) | Pico |
|---|---|---|---|---|
| 01 | 42 | -18,1 LUFS | 3,6 LU | -1,3 dBFS |
| 02 | 38 | -18,0 LUFS | 6,0 LU | -1,6 dBFS |
| 03 | 44 | -18,0 LUFS | 4,1 LU | -1,6 dBFS |
| 04 | 30 | -18,0 LUFS | 4,6 LU | -1,3 dBFS |
| 05 | 39 | -18,0 LUFS | 5,7 LU | -1,3 dBFS |

Cada `salida/` trae además `video_con_musica.mp4` (del agente de sonido; no lo medí ni lo revisé).

**El `sonido.json` del 02 cambió** con el nuevo momento de las piezas: las tres se pegan en 12,40 / 12,90 / 13,40 (antes 12,50 / 13,14 / 13,74) y hay dos sonidos nuevos, un soplido en 13,50 cuando crecen y un golpe en 13,86 cuando llenan la pantalla. El archivo quedó al día a las 04:42, antes de la mezcla final de las 06:25; conviene que el agente de sonido confirme que mezcló con esa partitura.

**Un tropiezo mío, ya reparado:** a las 06:45 una tanda mía que había quedado esperando volvió a escribir `salida/video.mp4` del 02 y del 05 con mi mezcla vieja. La detuve, mandé esos dos archivos a `/tmp/bizzcut-papelera/pisado_0645/` y restauré los del agente de sonido desde `versiones/final_con_sonido/`; comprobé con `cmp` que son idénticos byte a byte. `sfx.wav` y `mezcla.wav` de esas dos carpetas sí quedaron regenerados por mí (son archivos de trabajo, no entregas).

## Qué falta

- **Música:** ya está (`video_con_musica.mp4`, del agente de sonido). No la elegí yo; lo que me parecía que le iba a cada uno: 01 pulso electrónico seco que se detenga en «Cabe»; 02 algo juguetón y acústico que se impaciente y resuelva en «HOY»; 03 casi nada, porque el protagonista es el bolígrafo; 04 tensión de reloj 4 s y luego un acorde abierto; 05 ritmo ligero y constante.
- **Oído humano** sobre los cinco.
- El primer fotograma del 04 muestra el cartel y el muro entra en las primeras décimas; funciona, pero si quieres el muro completo desde el fotograma 0 es un cambio de una línea y un render.

## Qué debe decidir el dueño

1. **La promesa del 02.** Quité «lo ves hoy». Ahora dice «Lo pides hoy. Hoy ves el borrador.» Es cierta para la herramienta; confirma que también quieres sostenerla cuando el encargo te lo hacen a ti.
2. **«Fresquito».** ¿Se queda como negocio de ejemplo de toda la serie o prefieres otro rubro u otro nombre? Cambiarlo es editar `_comun/negocio/pieza.html` y volver a renderizar.
3. **La respuesta por mensaje.** Entrega el archivo y cierra con una pregunta y una línea sobre BizzCut, sin precio ni enlace. Decide si agregas enlace o precio y en qué momento de la conversación.
4. **Formato de lo que se envía.** Está en texto para pegar en el chat. Si lo prefieres como imagen o PDF con diseño, se hace aparte.
5. **Volumen.** La mezcla final quedó en -18 LUFS (la referencia IDEA v1 mide -17,2). Es decisión de oído: escúchalo en el celular junto a otros reels.
6. **Orden de publicación.** Sugerencia: 04, 02, 05, 03, 01, alternando colores y dejando el 01 lejos del 09.
7. **El cierre del 03** no nombra a BizzCut en pantalla (el texto de la publicación sí). Si quieres la marca en el video, cabe una línea más.

## Cambios pedidos por el coordinador y cómo quedaron

- Resultado convincente (01, 02, 05 y los demás): piezas de Fresquito en los cinco; ya no se usa nada de `docs/presentacion/img`.
- 02: la tira final ahora dice «el encargo que no se atrasa», más grande, centrada y dentro de la zona segura; promesa cambiada.
- 01: mientras se escribe el pedido la cámara se acerca y la barra llena la pantalla con «Tú pides:»; cierre recortado (20 s → 18,5 s); etiquetas de días, semana y cierre más grandes.
- 03: segunda mitad rehecha. Cuatro ideas que cualquier negocio ya tiene, cada una con su pieza de 560 px de ancho pegada en primer plano y con movimiento de cámara; cierre de 2,7 s; se quitó «las hace BizzCut»; la guía trae las siete con ejemplo y frase para pedir.
- 04: rehecho como reto («Encuentra tu producto») antes de renderizar.
- 02 (segunda vuelta): en «Hoy ves el borrador» las tres piezas crecen hasta ocupar casi todo el ancho, con la de maracuyá al frente, durante 1,6 s; los carteles no tapan ni quedan tapados.
- 05 (segunda vuelta): la barra del inicio quedó con el mismo margen que el título.
- Los cinco quedaron aprobados en imagen por el coordinador y congelados en `versiones/aprobada/`.
- Volumen: mi mezcla llegó a -17,0 LUFS en los cinco; la que quedó en `salida/` es la del agente de sonido, a -18.
- Versiones: lo anterior está en `NN/versiones/v1/`.

## Límites respetados

Nada salió del computador; sin commits; sin servicios de pago; sin otros agentes; sin personas ni marcas ajenas; nada borrado (lo descartado está en `/tmp/bizzcut-papelera/`). Fuera de mi carpeta solo agregué notas al final de `proyectos/lanzamiento/REGISTRO.md`.
