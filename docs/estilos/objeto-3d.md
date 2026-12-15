# Estilo objeto-3d (imágenes 9:16 para redes)

Imágenes de producto para Instagram y TikTok (1080×1920). El producto aparece como un **objeto físico en 3D**, inclinado, con capas y sombras, y alrededor lleva un titular grande, tarjetas y stickers. El equipo lo aprobó el 2026-12-14 con las 3 piezas de BizzCut. Se ve como si lo hubiera hecho un modelo de imagen, pero es HTML y CSS, así que se edita y se vuelve a sacar en segundos. Viene de la misma familia que las promos de BizzSound y Open Bot Avatar.

Las piezas aprobadas están en `proyectos/editor-imagenes-ig/salida/` (`bizzcut_ig_1_reel_en_minutos_amarillo`, `_2_tomas_a_reel_violeta`, `_3_tu_lo_pides_coral`) y el objeto solo en PNG transparente en `bizzcut_consola_pieza_amarilla.png`.

## Reglas (lo que se aprendió en 5 rondas)
- **Nunca personas.** Ni Dayanne ni nadie: ni fotos, ni fotogramas de tomas, ni celulares con alguien adentro. Tampoco promos ya editadas como relleno.
- **El protagonista es el producto, como objeto.** BizzCut es una consola de edición: pantalla con línea de tiempo (pistas VIDEO, TEXTO, FX y AUDIO, clips en degradé, palabras con una resaltada, silencios recortados en rojo rayado y el cabezal), LEDs, 4 perillas (CORTAR, SUBTÍTULOS, EFECTOS, RITMO) y 8 pads (CORTE, ZOOM, SUBS, FX, B-ROLL, SFX, MÚSICA, EXPORTAR), con 1 o 2 pads encendidos con brillo.
- **Una idea por pieza, y que sea un beneficio concreto:** «Tu reel listo en minutos.», «De 14 tomas a 1 reel.», «Tú lo pides. BizzCut edita.». Va en Jakarta 800 de 136 a 150 px con tracking negativo, y la segunda línea en un bloque de color girado unos −2° o en el color de acento.
- **Colores saturados, un fondo por pieza:** amarillo `#FFD60A` con consola negra y naranja `#FF7A1A`; violeta `#5B2BFF→#2A0E8F` con consola blanca y violeta `#6E3BFF`; coral `#FF7A3D→#F2295F` con consola crema y rosa `#F2295F`. El acento de la consola sale del fondo.
- **Claude va en chico.** La píldora «✦ Funciona con Claude» arriba a la derecha, el cursor «Claude» sobre un control y tarjetas «TÚ A CLAUDE · <orden>», que son lo que la persona le pide.
- **Capas alrededor del objeto:** de 1 a 3 tarjetas blancas giradas entre −4° y 6° con sombra larga (`0 24px 50px`), como «−38 s de silencios y errores», «112 efectos listos», «0:27 reel_final.mp4 · listo» o «9:16 Listo para Reels y TikTok». No más de 4 elementos sueltos.
- **Abajo fijo:** el botón «Pruébalo hoy →» y «Reels · Clases / Tutoriales · Promos».
- **El objeto puede salirse un poco del borde,** pero no se cortan textos ni controles importantes.

## Archivos (`kit/estilos/objeto-3d/`)
- `disp.js`:
  - `bizzcut(el, T)` arma la consola. `T` lleva x, y, escala, rx, rz, cuerpo, canto, pad, acento, pant, tinta, gris, lit, perilla, leds, sombra, estado, clips, grads, palabras y palabraOn.
  - `cursorClaude(el, x, y, color)`.
  - `orden(el, x, y, texto, color, rot)`.
  - `h(tag, css, padre, html)`.
- `base.css` (lienzo de 1080×1920, fuentes, grano) y `comun.js` (`logo()`, `onda()`, íconos `CHISPA` y `TIJERA`).
- `ejemplos/f1.html`, `f2.html` y `f3.html`: las 3 piezas aprobadas. `ejemplos/solo1.html`: el objeto solo, sobre fondo transparente.
- `render.sh`:
  - `./render.sh ejemplos/f1.html salida/` saca un PNG de 2160×3840 y un JPG de 1080×1920;
  - `./render.sh --solo ejemplos/solo1.html salida/ [sombra]` saca un PNG transparente recortado, con o sin sombra al piso.

## Para otro producto
Copia una pieza de `ejemplos/`, cambia el titular, los textos de las tarjetas y la paleta. Si el producto no es un editor, arma su objeto en otra función, al lado de `bizzcut()`, con la misma receta: cuerpo con canto en capas (`translateZ`), tapa, pantalla con su contenido real, controles con `translateZ` y la vista `rotateX(46deg) rotateZ(-22deg)`. Revisa la vista previa y un recorte a resolución completa antes de entregar.

## Ambientes: una plantilla, muchas campañas (`kit/estilos/objeto-3d/estaciones/`)
Cada ambiente es una ficha en `temas.js` (fondo, colores, consola, frase, orden a Claude) más su efecto en `estacion.html`. Ya están `invierno`, `primavera`, `verano` y `otono`. Para otra campaña se copia una ficha y se cambian los datos.

```bash
cd kit/estilos/objeto-3d/estaciones
node ../rapido.mjs --tam 1920x1080 --salida carpeta/ estacion.html#invierno estacion.html#verano
```

- `rapido.mjs`: un solo Chrome y páginas en paralelo. Las cuatro estaciones, ya con realismo, salen en unos 12 s.
- `estaciones/efectos.js`: nieve y escarcha (mapa de alturas con luz por píxel), flores, hojas, cítricos, palmas y gotas de agua. Lo que va sobre la consola se pega a la tapa y hereda la perspectiva.
- `bloques.js`: piezas con contenido para el mensaje (pedido → resultado, antes/después, subtítulo, celular, medidor).
- `efectos_extra.js`: neón, chispas y vidrio están bien; humo, confeti y líquido todavía se ven flojos.

**El mensaje bajo el logo** nunca es un subtítulo genérico con píldoras: va una frase con intención, la orden a Claude y lo que se obtiene, mostrado con dibujos. Nada tapa los nombres de los botones.

### Realismo de lo que se agrega (`estaciones/real.js`)
La primera versión gustó mucho, pero la fruta, las hojas y las flores se veían dibujadas. La receta que lo arregló:

- **`base(nombre, svg, ancho, alto, opciones)` y `poner(el, nombre, x, y, ancho, opciones)`**: toman cualquier SVG y le calculan relieve, textura, manchas, bordes secos y luz por píxel. La luz viene **siempre de arriba a la izquierda**, aunque la pieza esté girada.
- **`tajada({cas, luz, hondo, gajos, sem, pepas})` y `ponTajada(...)`**: cítricos con celditas de jugo, membranas, parte blanca, poros, pepas y grosor real.
- **`gotas()` y `gotaR(...)`**: agua con ventana reflejada, borde oscuro y sombra.
- **`avivar(tapa, ...)`**: consola con botones gruesos, perillas de metal, reflejo en la pantalla y sombra de contacto.

Reglas aprendidas:
- **Dos sombras por pieza:** una corta y oscura donde toca, otra larga y suave. `hondo` oscurece lo que está al fondo del montón.
- **Relieve bajo.** Con `amp` alto las hojas parecen papel arrugado y las flores, talladas. Flores: `amp` 4 y `grano` .25. Hojas secas: `amp` 11. Palmas: `amp` 5 y sin `borde` (las vuelve cafés).
- **Sobre fruta, hojas o flores, las gotas se hacen con `gotear()` o la opción `rocio: N` de `base()`**: aumentan lo que tienen debajo. `gotaR()` es solo para superficies oscuras; sobre una flor parece un ojo.
- **Un detalle vivo y pequeño por imagen:** huellas de pájaro, una mariquita, una bellota.
- Revisar siempre ampliado: los fallos no se ven en la imagen completa.

### Que se vea jugoso, no deshidratado
La primera fruta con relieve parecía cuero: celdas con borde oscuro y superficie mate. Lo que la volvió jugosa:
1. **Translúcida.** Cada celdita es oscura del lado de la luz y **se enciende del lado contrario**, porque la luz la atraviesa. Las uniones van claras, nunca oscuras.
2. **Poco contraste de sombra en la pulpa** (`DF` .3) y mucho color saturado.
3. **Mojada:** un destello por celdita, agrupados por zonas, más una franja suave de reflejo encima.
4. **Gotas que refractan** y **sombra teñida** del color de la fruta.

**Regla para cualquier material:** antes de darlo por bueno, preguntarse cómo responde a la luz de verdad. ¿La deja pasar (fruta, pétalo, hielo, hoja)? ¿Está mojado, encerado, mate o metálico? Ese detalle mínimo es el que le da vida.

Todo sorteo nuevo (rocío, gotas) usa su propia semilla. Si usa `az()`, mueve la composición ya aprobada.

### Nada que parezca HTML: todo se fabrica (`estaciones/taller.js` y `mensaje.js`)
Esta es la versión vigente de las estaciones. Reemplaza la consola de `bizzcut()` + `avivar()` y el bloque de mensaje con tarjetas.

**Letras**
- La palabra clave **es un objeto** hecho con el material de la escena: nieve, brasa, pulpa, jugo, césped, flores, madera, hojas. El material refuerza lo que dice la palabra (FRÍO de nieve, CALIENTE al rojo vivo).
- Lo que conecta va a pincel (`MAT.pintura`), plano y sin bisel. El bisel en letra fina se ve a plantilla.
- Cada letra lleva su giro, tamaño y altura (`rotulo`), como rotulada a mano.
- Nada de tarjetas, píldoras ni etiquetas tipo interfaz. La orden a Claude va escrita a mano en un papel pegado (`nota`) y los resultados son objetos (onda, globo, celular).
- Contraste antes que adorno: hojas rojas sobre fondo rojo no se leían; doradas, sí.

**`fabricar(ancho, alto, dibujar, material, opciones)`** convierte cualquier dibujo en pieza: relieve según la distancia al borde, material, grosor, sombra y gotas. Un material nuevo es una función en `MAT`.

**Consola (`consolaReal`)**
- Se veía rara porque estaba muy inclinada (44°) y lo demás se veía casi desde arriba: **todo en la escena comparte cámara** (hoy, `rx` 24).
- Es un mapa de alturas con una sola luz (`iluminar`): las perillas proyectan sombra de verdad, los botones son cóncavos y la tapa lleva tornillos y junta.
- Los botones llevan íconos, no palabras. La pantalla muestra un reel y su línea de tiempo, con un paisaje de la estación.

**Para otra campaña:** ficha en `temas.js`, textos y posiciones en `TXT` (`mensaje.js`), ambiente en `FX` (`estacion.html`). Las cuatro salen en unos 20 s.

Fuentes agregadas en `fuentes/`, de Google Fonts vía Fontsource: Titan One, Shrikhand, Kaushan Script, Gochi Hand (en uso); Caveat Brush, Knewave, Chango, Bowlby One, Reenie Beanie (disponibles).

Las cuatro imágenes aprobadas (2026-12-15) están en `estaciones/referencia/`. Cualquier cambio al motor se compara contra ellas.

### En video (`estaciones/video_invierno.html` + `sonido_invierno.json`)
Primer video con esta estética: 10 s, 1920×1080. **Pendiente de que el usuario lo apruebe.** Render: `node kit/herramientas/render.js kit/estilos/objeto-3d estaciones/video_invierno.html salida.mp4 --cpu --workers 1`.

La página publica `window.__timelines.inv` con `seek(t)`: todo sale de `cuadro(t)`, sin CSS animado ni azar por fotograma, así que el mismo segundo siempre da la misma imagen. Los tiempos están juntos en `Q` y la cámara en `CAM`.

Efectos que sirven para otras piezas:
| Efecto | Cómo se hace |
|---|---|
| Congelar letras | Mapa `orden` por píxel (posición + ruido): cada punto aparece a su hora con un frente de hielo brillante. La nieve viaja desde el viento hasta la letra y los carámbanos crecen al final |
| Prender carbón | Letras de carbón que caen una a una; encima, la versión en brasa aparece con otro mapa. Calienta en orden rojo → naranja → amarillo: si se mezcla amarillo directo sobre negro, sale verde sucio |
| Lava viva | Se multiplica el color por ruido que se mueve con `t`, más fuerte en las zonas claras |
| Derretir nieve | `masa()` se recalcula en cada fotograma con los radios encogiéndose; cada montoncito tiene su aguante (`FM`) y en las esquinas queda algo |
| Encender la consola | `consolaReal` con `apagada: true` debajo y con `soloCara: true` encima, recortada por zonas (pantalla, luces, perilla, botones) |
| Nota que se escribe | Papel en blanco y tres copias con texto que se destapan por renglón |

Las chispas naranjas sobre azul van en mezcla normal: con `screen` se vuelven rosadas.
