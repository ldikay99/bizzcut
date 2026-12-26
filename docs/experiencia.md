# Lo que aprendimos

Cada línea de aquí costó una ronda de correcciones. Vale para cualquier pieza y para cualquier IA. Lo que se exige hoy, con medidas y lista de revisión, está en `docs/criterio.md`; si algo de aquí lo contradice, manda aquel.

## Qué hace que algo se vea de otro nivel
- **El material convence por cómo responde a la luz.** La primera fruta tenía textura perfecta y parecía cuero. Al volverla translúcida y mojada, cobró vida.
- **Una sola cámara y una sola luz.** Un objeto en otra perspectiva delata el montaje, aunque esté bien hecho.
- **El texto pertenece a la escena, y se lee.** Una palabra protagonista puede ser de un material (FRÍO, de nieve). Las frases van en letra limpia, con la luz y la sombra de la escena: así están los reels realistas aprobados. Lo que lo arruina es la letra sin integrar, como calcomanía, y la letra 3D que no se lee.
- **Dos sombras por objeto:** una corta y oscura donde toca, otra larga y suave, teñida de su color.
- **Un detalle vivo y pequeño:** huellas de pájaro, una gota que se suelta, una mariquita.
- **Ampliar siempre.** Los defectos no se ven en la vista completa.

## Por qué todo se parecía
Cada estilo tenía un solo ejemplo, y los siete ponían lo mismo en el mismo sitio: titular arriba a la izquierda, dibujo en medio, pie abajo. Copiar el ejemplo y cambiar texto y color da siempre la misma pieza.
- **La composición se decide aparte del look.** Primero qué manda (foto, palabra, objeto, datos); después, la letra y el color.
- **No todos piden crear.** Muchos quieren arreglar una foto, un meme o «uno como este». Meterles un estilo encima es no haber escuchado.
- **Un recorte se revisa ampliado.** A tamaño normal no se ven los agujeros, los halos ni el plato que se coló detrás del perro.
- **La sombra sigue el contorno por donde toca el suelo.** Una elipse genérica abajo hace flotar al sujeto.

## Cuándo no hace falta 3D
El repo dominaba el 3D y todo empezaba a parecerse. No siempre hay necesidad de un formato 3D en los textos: hay que saber cuándo usar qué. Guía completa en `docs/cual-estilo.md`.
- **Se elige por lo que la pieza tiene que lograr.** Desear: objeto. Entender: isométrico. Aprender: cuaderno. Creer: datos o la pantalla real. Recordar una frase: tipografía.
- **Un estilo se reconoce por lo que prohíbe.** El suizo no lleva sombras; el semitono no lleva una tercera tinta; el cuaderno no lleva letra de computador. Si se le presta algo de otro, deja de ser ese estilo.
- **El texto se escribe antes de componer.** Si no cabe, se corta el texto.
- **Un feed sano alterna dos o tres estilos.** Uno solo cansa; más de tres ya no parece una marca.
- **Lo de ejemplo se dice.** Un gráfico con datos de demostración lleva «Datos de ejemplo» en el pie.

## Lo que costó en los estilos en HTML
- `scale` sobre un `<rect>` de SVG lo saca de su sitio: se animan atributos (`attr: { y, height }`).
- Un `<h1>` sin tamaño propio duplica el de su contenedor.
- Los números que corren no pueden ir con `onUpdate`: se calculan del tiempo en `Pieza.registrar(tl, { cuadro })`.
- Un recorte que revela texto de izquierda a derecha deja una rendija visible al inicio si no se oculta el elemento hasta su turno.
- La hoja de contacto de `--fotos` junta todo lo que haya en la carpeta: carpeta nueva en cada pasada.
- Una máscara de texto justa corta los descendentes («Llega hoy.» salió con la g y la y mochas): toda máscara lleva aire abajo, y se prueba con un texto que tenga g, y o p.
- Una barra que tacha se coloca midiendo la línea, con la fuente ya cargada; puesta a ojo con un porcentaje, cae en el borde de las letras.
- Zona segura 9:16: una sola tabla, en `docs/06-piezas-html.md`. `Pieza.encajar` mete un diseño entero en ella sin rehacerlo.
- Una fila completa de interfaz no admite zoom dentro de su ventana: se amplía un dato suelto.

## Qué hace que un video no aburra
- **La cámara viaja.** Todo quieto en el centro se siente como una diapositiva. Se mueve la escena, no la frase que se está leyendo.
- **Las cosas pesan:** anticipan, caen, golpean y se asientan.
- **Cada cambio cae en la palabra o en el golpe que lo pide.**
- **Una idea a la vez,** y un solo efecto protagonista.
- **La persona manda.** Nada sobre su cara; los efectos pasan alrededor.
- **Lo real gana.** Pantallas reales, productos funcionando, adaptaciones hechas de verdad.

## Qué vende
Para piezas que venden algo; otras tienen otro propósito (`docs/criterio.md`, sección 1).
- Empieza por un dolor que la persona reconoce, no por el nombre del producto.
- El beneficio en grande; la función, en chico.
- «Comenta PALABRA» sin la dirección en pantalla.
- El producto completo acompaña al video. Vender un video sin material no sirve.

## Los efectos de sonido que encantaron
Solo cuando piden sonido.

La pieza «IDEA» (`proyectos/ig-idea/versiones/v1_aprobada/`, con su partitura `sonido_idea.json`) es la referencia de sonido. Funciona por cuatro cosas:
- **Cada cosa suena a lo que es.** El código, la nieve, el fuego y la fruta tienen cada uno su sonido propio. Ningún efecto genérico.
- **La nota cae un instante antes del cambio.** Avisa: el oído llega primero y el ojo confirma.
- **El golpe grande va justo en el cambio,** no antes ni después.
- **Nada se repite seguido.** Dos veces el mismo efecto pegado suena a máquina.

## Los reels cinematográficos (estilo cine-producto)
Lo que costó llegar a «ahora sí me gustó». La lista para revisar cada pieza está en `docs/estilos/cine-producto.md`.
- **El texto se juzga antes de animar.** Lo ambiguo o genérico se rechaza siempre, por bonita que sea la toma. Cada frase pasa cuatro preguntas: ¿llama?, ¿se entiende sin sonido?, ¿es verdad?, ¿se ve lo que dice?
- **El final se recuerda más que el medio.** Un cierre con fondo liso y el nombre fue «lo único malo» de una pieza que gustó. El que gustó vuelve al escritorio del inicio, ya vacío: cae solo el producto, se encienden las líneas de la hoja y **el resultado se levanta como una maqueta con luz propia**, mientras la cámara baja a su altura.
- **La llamada a la acción se dice completa:** qué comentar y qué pasa después. «Te aviso cuando abra» se rechazó; no hay que insinuar que se regala nada.
- **Los logos no se censuran.** Borrosos o pixelados se ven feos y hacen dudar. O van bien, o no van. Si son de otros: con permiso y sin afirmar que fallan.
- **La palabra es de su objeto.** Si sigue en pantalla cuando la cámara ya llegó al siguiente, parece un error aunque sean tres décimas.
- **Lo que cae no cruza por detrás del texto.** Se busca otra caída, no otra letra.
- **De un solo color parece plástico.** Pan, carne y hojas necesitan manchas, relieve y un tono distinto arriba que a los lados. Y el fondo, de otro color que el producto: un pan naranja sobre pared naranja se pierde.
- **Un fotograma malo se nota.** La tarjeta gráfica dejó partes en negro en 2 de 84 fotogramas y en las fotos sueltas no salía. Se revisan todos los del borrador, no una muestra.
- **El desenfoque de movimiento necesita muchos instantes.** Con pocos se ven copias escalonadas. Regla: que entre un instante y el siguiente nada se mueva más de un píxel y medio.
- **«Faltan sonidos» no se arregla con muchos.** Primero se llenó el fondo de aire y sonó «como estática». Después se pusieron capas en cada golpe, rebote y palabra, 275 sonidos en 24,6 segundos: «tiene demasiados sonidos y ninguno encaja». La regla de ahora: un sonido por acción que el ojo mira, con una sola grabación de esa cosa, máximo 3 por segundo y silencio en medio (`docs/sonido-por-capas.md`, pendiente de aprobación).
- **Las medidas no oyen.** Una mezcla puede cumplir la sincronía, el volumen y el piso de ruido y estar mal. Antes de aprobar, una persona la oye.
- **Se mide antes de prometer.** Tres fotogramas de verdad dicen cuánto tarda el video. En Blender, Cycles tardó parecido en todas las tomas y EEVEE pasó de 6 a entre 87 y 180 segundos por fotograma según la escena: se usa Cycles.
- **Una pantalla quieta se siente muerta.** Si el texto dice que algo entra solo, eso tiene que entrar mientras se lee, a mitad de la toma, y no antes de que empiece.
- **Se espera a que algo esté listo, no unos segundos fijos.** Con la máquina cargada, una espera fija da fotos a medio dibujar.
- **Si el pedido son dos videos, son dos.** No se cambia un encargo por suponer que otro lo reemplaza.

## Lo aprobado se versiona
- Cuando una pieza gusta, **se congela** en `proyectos/<p>/versiones/vN_<nota>/`: video, audio, partitura de sonido, fuente y el motor que usó, con un `LEEME.md` que diga cómo volver a renderizarla.
- **Lo entregado también lleva número, aunque no se apruebe:** v1, v2, v2b, v3… Nunca se reemplaza ni se borra una versión que alguien ya vio, y se guarda junto a su fuente, porque a veces se prefiere la anterior. `cine-producto` lo hace solo.
- Esa carpeta es de solo lectura. **Los cambios van en una versión nueva (`v2_…`), nunca encima.**
- Se copia también el motor porque el kit sigue cambiando: sin él, la pieza aprobada deja de poder repetirse.
- A git van la fuente y la partitura. Los `.mp4` y `.wav` no.

## Lo que se rechazó, para no repetirlo
| Qué | Por qué | Qué funcionó |
|---|---|---|
| Subtítulos genéricos, píldoras y tarjetas bajo el logo | Texto de relleno | Piezas que muestran algo: una nota, una onda, un celular |
| Consola muy inclinada | No compartía cámara con el resto | Todo visto desde el mismo ángulo |
| Splash de pintura | Se veía falso | Nieve, hielo, fuego y fruta calculados punto por punto |
| Caricaturas y personajes 2D en un reel | Infantil | Efectos sobre la persona real |
| Terminal para mostrar cómo se pide | Frío y técnico | La app de Claude |
| Láminas de clase en un tutorial | Parecía de celular | Mac real a pantalla completa |
| Abrir con un zoom gigante o imagen borrosa | Confunde | Empezar en el README |
| Cambiar solo el nombre y un color | No es adaptar | Marca, módulos, catálogo y tono nuevos |
| Guion de 27 minutos | Imposible de editar | 6 a 8 minutos, un gancho, una demo, un reto |
| Voz clonada plana | Suena a robot | Sin voz, o la voz real encajada palabra por palabra |
| Música por defecto | Le quita decisión a quien edita | Solo efectos, más la versión muda |
| Varias versiones con el mismo encargo | Salen iguales | Libertad creativa; fijar solo objetivo y límites |
| Al replicar una referencia, cambiar sus escenas por otras «mejores» | Pidieron esa, no otra | Réplica plano por plano, con marca y mensaje propios |
| Traducir los textos de la referencia | No decían nada del negocio | Copiar la forma y escribir el mensaje desde el propósito |
| Demasiadas paletas, cuadros llenos, cortes secos y escenas repetidas | Se nota barato | Un color que manda, un protagonista por cuadro y transiciones con motivo |
| Enseñar resultados en muchos mensajes o listas largas | La persona se pierde | Lista corta, ruta completa y una pregunta (skill `revision-final`) |

## Cómo trabajar con quien pide
- Entre una aprobación y la siguiente, decide la ejecución y avanza. El storyboard y la variante los aprueba la persona.
- Haz lo que pidió y solo eso. Una idea de más se dice en una línea; no se construye.
- Si pide un cambio en un tramo, se rehace ese tramo y el resto queda idéntico.
- Muestra resultados pronto y di la verdad de lo que falta.
- Entrega sin pendientes. Un defecto que viste y no arreglaste es peor que uno que no viste.
- No adivines tiempos, cifras ni estados: mídelos o dilo.
- Comprueba en vivo si algo funciona. Los documentos viejos no bastan.

## Cuidados técnicos
- **Video:** H.264 nivel 4.0, yuv420p, BT.709 completo. Con otros niveles, algunas gráficas se cuelgan al reproducir.
- **Un solo proceso de render** (`--workers 1`). Con varios aparecen mosaicos corridos.
- **Canvas animado a mano** (`cuadro(t)`): nada de azar por fotograma ni de temporizadores.
- **Mezclas de color:** naranja con `screen` sobre azul sale rosado; amarillo a medias sobre negro sale verde.
- **No se borra nada:** a una papelera. Las entregas no se sobrescriben; lo aprobado se congela en `versiones/`.
