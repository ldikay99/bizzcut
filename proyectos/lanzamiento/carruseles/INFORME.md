# Informe · diez carruseles de producto (versión 2)

Carpeta: `/home/dikay/Documentos/bizzcut/proyectos/lanzamiento/carruseles/`

## Qué hay
Diez carruseles, 96 láminas de 1080×1350. Cada carpeta trae `carrusel.html` (fuente), `salida/NN.jpg` (una por lámina), `publicacion.md` (texto, llamada, etiquetas, texto alternativo, respuesta por mensaje, fuentes) y `lo_que_se_envia/` (la hoja que se promete, en `.jpg` para mandar y en `.md` para pegar).

| # | Carpeta | Láminas | Palabra | Qué cuenta · a quién le importa · qué se lleva |
|---|---|---|---|---|
| 01 | `01_pagina_jabon` | 10 | PÁGINA | La misma página de un jabón, antes y después de seis cambios, con el porqué de cada uno. Para quien vende en línea y no sabe por qué no le compran. Se lleva seis arreglos que puede hacer hoy. |
| 02 | `02_anuncio_desarmado` | 10 | ANUNCIO | Un anuncio de tenis desarmado en seis piezas: qué trabajo hace cada una y cómo copiarla. Para quien hace sus propios anuncios. Se lleva una ficha de seis renglones. |
| 03 | `03_foto_cafe` | 10 | FOTO | Cómo fotografiar un producto con una ventana, una cartulina y el celular, y cuáles cinco fotos tomar. Para quien no tiene estudio. Se lleva un montaje que repite en casa. |
| 04 | `04_una_linea` | 9 | CLARO | Tres preguntas que convierten «calidad y buen servicio» en una línea que la competencia no puede copiar. Para cualquier negocio. Se lleva la plantilla y dos pruebas. |
| 05 | `05_siete_dias` | 10 | LANZAR | Una panadería inventada prepara un lanzamiento durante ocho días, y por qué funciona cada día. Para quien va a sacar algo nuevo. Se lleva un calendario copiable. |
| 06 | `06_test_5_segundos` | 10 | TEST | Seis preguntas para saber si se entiende lo que vendes en cinco segundos, con puntaje que dice qué hacer. Para quien tiene página, perfil o empaque. Se lleva un diagnóstico y el siguiente paso. |
| 07 | `07_descripcion_corregida` | 9 | TEXTO | Seis frases gastadas de una descripción de miel, tachadas y reemplazadas, con la razón. Para quien escribe sus propias descripciones. Se lleva los reemplazos y la prueba del tachado. |
| 08 | `08_empaque` | 8 | EMPAQUE | La misma vela en tres empaques que le hablan a tres compradores distintos, y cómo elegir. Para quien vende producto físico. Se lleva tres preguntas y cuatro pruebas. |
| 09 | `09_pedir_un_reel` | 10 | EDITOR | Las cinco líneas de un pedido de edición que no necesita correcciones; BizzCut es el protagonista. Para quien encarga o hace videos. Se lleva la plantilla del pedido. |
| 10 | `10_guion_30s` | 10 | GUION | El video de un producto en seis tomas con tiempos, texto en pantalla y el porqué. Para quien va a grabar su producto. Se lleva el guion; BizzCut solo en el cierre. |

Diez direcciones visuales distintas: interfaz menta (01), plano técnico azul (02), fotográfico terracota (03), pizarra y tiza (04), álbum de recortes (05), pop plano rosa y azul (06), periódico (07), ilustración vectorial durazno (08), objeto 3D aprobado sobre violeta (09), claqueta amarilla (10). BizzCut protagoniza uno (09) y aparece en el cierre de otro (10).

Herramientas propias en `_comun/`: `lam.js` y `base.css` (láminas y capas continuas entre láminas), `sacar.sh` (saca y revisa), `revisar.mjs` (revisión automática), `fichas.py` (genera las hojas que se envían), `desborde.mjs` (comprueba que quepan). Fuentes en `_fuentes/` con su `LICENCIAS.md`.

## Versión 2: qué cambió tras la revisión del coordinador
La versión anterior completa (fuente, salidas, publicación y hoja) quedó en `<carrusel>/versiones/v1/`; las herramientas, en `_comun/versiones/v1/`.

- **01:** «No reseca» pasó a «Con 12 % de avena molida y miel» (lámina 6 y página final); la lámina de dudas ya muestra tres preguntas, y la página final también.
- **02:** tenis redibujado (puntera redonda, caña, lengüeta, cordonera con ojales y lazo, suela gruesa); en el despiece la cordonera sube como una sola pieza. La pieza 4 se llama «La garantía» en láminas, hoja y texto.
- **03:** la luz de la ventana ya no cae sobre el título de la portada ni sobre el de la lámina 4; vapor suave con volumen; la tarjeta «¡Gracias!» ya no queda bajo la ficha; la ventana del montaje ya no roza el título.
- **04:** la línea sale literalmente de las tres respuestas: «Lista el mismo día, para que no te quedes a pie si vas al trabajo en bici» (lámina 6, hoja y texto). El texto de la lámina 8 se separó del borrador. La bici de la portada se separó del título.
- **05:** «LUNES · EL QUE CASI NADIE HACE» va en dos renglones y ya no lo tapa la foto.
- **06:** cada pregunta muestra la página ficticia «Turnia» en un celular que se va arreglando, con el cambio de esa pregunta resaltado. «Una foto genérica de gente sonriendo».
- **07:** se quitó el dato de las 24 cucharadas; ahora es una cuenta que el lector repite («500 g. A 15 g por día, te dura un mes»; 15 × 30 = 450). Frasco en estilo grabado en la portada y en el cierre. El pie ya no toca el filete.
- **08:** el sello de la bolsa cabe dentro del círculo («BRASA · A MANO»).
- **09:** espaciado de letras y palabras abierto en títulos, tarjetas y hoja. Las cinco láminas de líneas ya no repiten la consola: muestran su pantalla de cerca con el efecto de cada línea (qué se queda, paso a vertical, gancho al segundo cero, cortes, subtítulo resaltado). «Es todo el trabajo» pasó a «Con BizzCut, tú pides y revisas», con lo que hace según su README y que el resultado se revisa.
- **10:** la toma 1 dibuja un bolso viejo y distinto, no la mochila. La toma 4 son dos planos; la 2 dice que el nombre entra a los 2 segundos y la 5 que las cosas salen una a una, para cumplir la regla de los 3 segundos. Resumen y hoja cuadrados. El cierre dice «te arma un primer corte para revisar».
- **Sin cambios de contenido:** 05 y 08 fuera de lo dicho; las hojas de 03, 05, 06, 07 y 08.

## Qué revisé y cómo
- **Automático, en las 96 láminas:** `revisar.mjs` mide en Chrome cada texto: ninguno por debajo de 34 px, fuera del margen de 48 px ni cortado por su caja. En la versión 2 también detecta **elementos que se cruzan**: algo pintado encima o pegado a un texto (incluidas las capas continuas) y dos textos que se pisan. Con la prueba nueva salieron y se corrigieron el caso del 05, el pie del 07 contra el filete, dos títulos del 03 y uno del 09. Los diez dan «sin avisos». Límite: no revisa los textos que son parte de un dibujo (etiquetas dentro de ilustraciones); esos los miré a ojo.
- **Tamaño:** `ffprobe` sobre todas las salidas: 1080×1350.
- **A ojo, ampliadas (por pares a 784 px por lámina o a tamaño completo):** todas las láminas cambiadas, y completas las de 02, 04, 08 y 09. Del 05 miré 3–4 y 5–10; del 06, 3–4 y 7–10; del 07, la portada, 5–6 y el cierre; del 10, 3–6 y 9–10. Las demás no cambiaron desde la versión 1 o solo cambiaron por la plantilla común.
- **Las diez hojas que se envían:** miradas las diez ampliadas en la versión 2; caben sin chocar con el pie.
- **Las diez portadas juntas** y su **recorte 3:4 de la cuadrícula**: revisados en la versión 1; en la 2 cambiaron las portadas de 02, 03, 04, 07 y 09 y volví a armar la hoja conjunta.
- **Verdad:** todos los productos son ficticios y se dice. Ya no hay ningún dato externo. Lo que se afirma de BizzCut sale de su README.

## Qué falta
- El usuario de la cuenta no aparece en ninguna lámina.
- No se publicó, no se subió ni se hizo commit de nada. No se borró nada.

## Qué decide el dueño
1. **Cómo se entrega BizzCut** a quien comente EDITOR o GUION: las respuestas explican qué hace y abren conversación, sin prometer el repositorio ni dar precio.
2. Si «tú pides y revisas» y «un primer corte para revisar» describen bien lo que BizzCut entrega hoy.
3. Si las ofertas personales de las respuestas («mándame tu página y te digo qué entendí») las va a cumplir; si no, hay que quitarlas de `publicacion.md` de 01, 04, 06 y 07.
4. Orden de publicación. Sugerencia: empezar por 06 o 02 y dejar 09 y 10 separados entre sí.
5. Las palabras para comentar no repiten las de los videos (TIEMPO, HOY, FRASE, VITRINA, PIEZA).
