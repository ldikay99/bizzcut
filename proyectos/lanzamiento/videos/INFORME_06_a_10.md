# Informe · videos 06 a 10 («el oficio y la curiosidad»)

Carpeta: `/home/dikay/Documentos/bizzcut/proyectos/lanzamiento/videos/`

Este informe se llama `INFORME_06_a_10.md` porque `INFORME.md` ya existía (es el de los videos 01 a 05) y no se sobrescribe.

## Qué hay

Cinco videos verticales (1080×1920, 30 fps, H.264 High 4.0, yuv420p, BT.709), los cinco terminados:

| N.º | Carpeta | Dura | Palabra | Qué cuenta y cuál es la recompensa | Estado |
|---|---|---|---|---|---|
| 06 | `06_plano/` | 20,0 s | PLANO | Un botón 3D se construye en 4 pasos con código real en pantalla (forma, altura, luz, material). Recompensa: el botón se enciende en naranja y aparece la consola completa hecha igual. | entregado (v4) |
| 07 | `07_onda/` | 25,6 s | ONDA | Un «pop» desarmado en golpe, cuerpo, aire y cola, dibujado con una sola línea. Recompensa: las 4 partes se juntan y la onda completa late. | aprobado por el coordinador |
| 08 | `08_cara/` | 21,8 s | CARA | La misma lata se ve barata o cara según 4 cambios (una luz, sombras, la palabra dentro de la escena, un detalle vivo). Recompensa: antes y después en pantalla partida. | entregado (v3) |
| 09 | `09_estudio/` | 23,6 s | ESTUDIO | Detrás de 6 segundos de video hay 6 oficios; el revisor devuelve la pieza una vez. Recompensa: el video real (IDEA v1) se reproduce dentro del mundo. | aprobado y congelado |
| 10 | `10_truco/` | 22,2 s | TRUCO | Reto: ¿cuál de las cuatro imágenes se hizo solo con código? Respuesta: las cuatro, y se muestra el código real de la nieve. | entregado (v2) |

En cada carpeta:

- `video.html`, `escena.js`, `portada.html` (fuente) y `sonido.json` (partitura de efectos).
- `salida/video.mp4` (con efectos), `salida/video_sin_sonido.mp4`, `salida/video_con_musica.mp4` (efectos + música original), `salida/portada.jpg` (1080×1920, compuesta aparte), `salida/publicacion.md` (texto, llamada, etiquetas, texto alternativo, respuesta por mensaje y respuesta pública).
- `lo_que_se_envia/` con el archivo real que promete el cierre:
  - 06: `plano_del_boton.md` y `boton.html` (el botón funcionando, se abre en cualquier navegador)
  - 07: `guia_de_sonido.md`
  - 08: `lista_de_revision.md`
  - 09: `mapa_del_estudio.md`
  - 10: `como_se_hace.md`
- `trabajo/`: renders intermedios, registros y `sfx_final.wav`.
- `versiones/`: 08 tiene `v1/` y `v2/` completas; 09 `v1_aprobada/` y 07 `aprobada/` (las puso el coordinador).

## Cinco estilos distintos

Hoja conjunta de las cinco portadas revisada: ninguna se parece a otra.

| | Fondo y paleta | Letra | Imagen | Estructura |
|---|---|---|---|---|
| 06 | tapete de corte verde, cotas amarillas | JetBrains Mono | plano técnico que se vuelve objeto | 4 pasos con código |
| 07 | rosa chicle, tinta, crema | Anton | una sola línea continua | despiece de un sonido |
| 08 | blanco, negro, rojo; foto a sangre | Inter Tight | lata y mangos pintados por pixel | antes y después en 4 saltos |
| 09 | aguamarina, bloques de juguete | Plus Jakarta 800 | mundo isométrico | recorrido por 6 oficios |
| 10 | pared hueso, piso de madera, terracota | Abril Fatface + Special Elite | sala de museo con cuadros | reto con cuenta atrás |

Solo el 06 construye un objeto 3D de material; ninguno usa letras 3D como recurso propio (las del 10 están dentro de las piezas del repo que cuelgan en los cuadros).

## Comprobaciones

- Cada video terminado se revisó por fotogramas (uno cada 0,5 s) con las zonas de Instagram marcadas: nada importante arriba de 220 px, abajo de 350 px ni en el borde derecho inferior; sin elementos que se tapen, salvo la tarjeta de código del 10, que cubre el cuadro a propósito.
- `render.js` verificó cada archivo; fotogramas: 600, 768, 654, 708 y 666.
- Sonido (objetivo −17 LUFS ± 1, pico ≤ −1 dBTP):

| | `video.mp4` | `video_con_musica.mp4` | Música |
|---|---|---|---|
| 06 | −17,3 LUFS · −1,7 dBTP | −17,5 LUFS · −2,8 dB | Paso a paso |
| 07 | −17,3 LUFS · −1,4 dBTP | −17,4 LUFS · −1,5 dB | Buen pulso |
| 08 | −17,3 LUFS · −2,0 dBTP | −17,9 LUFS · −2,0 dB | Luces bajas |
| 09 | −17,2 LUFS · −1,2 dBTP | −17,3 LUFS · −1,6 dB | Día de feria |
| 10 | −17,3 LUFS · −1,6 dBTP | −17,4 LUFS · −1,7 dB | Café tibio |

  Medido sobre el archivo final (AAC) con ebur128 de ffmpeg.

**Pendiente de tu oído.** No puedo oír. Los números cumplen, pero para llegar a −17 LUFS con efectos sueltos hizo falta subir entre +16 y +21 dB antes del limitador: conviene escuchar si algún golpe suena aplastado. La música entra 9 dB por debajo de su nivel, con salida de 1,2 s; la elección de pieza es por carácter escrito en `LISTA.txt`, no por oído.

## Verdad de lo que se muestra

- Código en pantalla: en el 06 son las fórmulas que de verdad pintan el botón; en el 10 es un fragmento de `kit/estilos/objeto-3d/estaciones/efectos.js`.
- Las cuatro imágenes del 10 son las estaciones reales del repo. El video del 09 es IDEA v1 (solo los primeros 59 fotogramas, para que no aparezca su «Comenta IDEA»).
- Sin personas, sin precios, sin plazos, sin cifras ni clientes. Ninguna respuesta promete el repo gratis.
- En el 06 rehíce la imagen de la consola para quitar «en minutos», que no está comprobado (`06_plano/consola_fuente.html`; la anterior quedó en `06_plano/trabajo/consola_v1_en_minutos.png`).

## Decisiones que son tuyas

1. Las cinco respuestas por mensaje ofrecen BizzCut de forma suave después de enviar el archivo: revisa el tono en cada `publicacion.md`.
2. El 09 se publica después de IDEA (lo anotó el coordinador), porque la muestra dentro.
3. Qué versión publicar: con efectos solos o con música.
4. El 10 muestra piezas con la marca BizzCut en los cuadros; es el único donde el producto es el tema.

## Cosas que debes saber

- **Tropiezo:** sobrescribí por error `_comun/fuentes/LICENCIAS.md`, que era del otro agente. Lo reconstruí con su texto (tomado de su registro) y agregué al final la sección de mis fuentes. Conviene que alguien lo compare con el original si existe copia.
- Herramientas que creé en `_comun/`: `base.js`, `encola.sh`, `hojas.py`, `sonar_b.py`, `entrega_b.sh`, `musica_b.sh`. No toqué `sonar.sh`, `portada.sh` ni el resto.
- No borré nada. Lo reemplazado está en `/tmp/bizzcut-papelera/` con prefijo `06_` a `10_` (entregas anteriores y carpetas de fotos viejas). La primera composición del 10 (cuadros en fila, se veían chicos) quedó en `10_truco/trabajo/v1_fila/`.
- El 08 pasó por tres versiones: v1 no se veía «cara»; v2 la rehízo entera; v3 corrige mango cortado, etiqueta de la lata, gotas y cáscara.
- Nada salió del computador: sin commit, sin publicar, sin créditos de servicios, sin sonidos de la carpeta prohibida (solo `kit/sonidos/`).

## Última ronda (arreglos pedidos por el coordinador)

Lo anterior quedó guardado en `06_plano/versiones/v4/`, `08_cara/versiones/v3/` y `10_truco/versiones/v2/`. Cada cambio se comprobó en foto ampliada antes del render y el video final se revisó por fotogramas.

- **06 (v5):** la línea de código cabe entera en su caja (letra de 36 px); en el cierre la consola sube y se ve completa, y el texto tiene aire abajo; la portada dice «Así se hace con código».
- **08 (v4):** el mango cortado se cambió por un segundo mango entero, más pequeño, girado y con su hoja (misma luz y mismas dos sombras); «SODA NATURAL» se lee completo; portada nueva.
- **10 (v3):** las fichas son más anchas y «Técnica: código» cabe; el título desaparece antes de que la cámara deje el cuadro B.

Las medidas de sonido de `video.mp4` de esta ronda están en la respuesta final; `video_con_musica.mp4` de 06, 08 y 10 corresponde a la imagen anterior y lo rehace el agente de sonido junto con la mezcla final.
