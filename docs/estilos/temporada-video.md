# Estilo temporada-video (reel vertical de campaña)

Es objeto-3d llevado a una historia vertical de 15 s: objetos que parecen reales, letras hechas de materiales y un cambio de mundo cada 2 segundos. Aprobado el 2026-12-15 con el video de Navidad («la animación estuvo perfecta, estilo, todo»). Referencia: `kit/estilos/objeto-3d/estaciones/referencia/navidad_video.jpg`. Materiales y luz: `docs/estilos/objeto-3d.md`.

**Úsalo para** Navidad, Año Nuevo, San Valentín, Black Friday, lanzamientos y aniversarios. Sin personas.

## Primero qué es
El video de Navidad gustó mucho y aun así dejó una duda: «se sabe que es un producto, pero no se entiende qué». Una cuenta nueva no tiene historial que lo explique. Por eso:
1. **Antes de vender se responde «qué es» y «qué hace por mí»**, en grande y en la primera mitad. El nombre con una línea chiquita al final no cuenta.
2. **Se muestra el antes y el después** de algo que el público reconoce como suyo, no el aparato encendiéndose.
3. **Prueba:** alguien que nunca oyó de la marca ve el video una vez y sin sonido. ¿Puede decir qué es, para qué sirve y qué hacer ahora? Si no, falta guion, no efectos.

**Cómo se resolvió:** 16 s delante de la parte aprobada, con un personaje (Copo, un muñeco de nieve que graba su primer video): grabar es fácil → editar es eterno → solo pídelo → adiós, silencios → ¡listo! → «BizzCut, tu editor de video con IA». Fuente en `proyectos/estaciones-bizzcut/copo/`.
- **Unir dos partes sin corte:** la nueva termina dentro de la primera escena de la vieja (mismo regalo, misma nieve); solo se acerca la cámara.
- **Un personaje que sostiene algo lo agarra con su cuerpo:** el brazo nace detrás del torso y los dedos pasan por delante del objeto. Manos sueltas pegadas al cartel se ven falsas.

## Cómo está armado
| Regla | Cómo se ve en Navidad |
|---|---|
| Un objeto guía que abre y cierra | El regalo: al final la tapa vuelve a caer y el último fotograma es el primero |
| Un color de mundo por escena | Azul → rojo → verde → azul → rojo. Nunca dos seguidas iguales |
| La palabra clave es del material que nombra | FRÍO de nieve, CALIENTE de carbón encendido, 24 de terciopelo |
| Lo que conecta va a pincel | «ábrelo antes del», «edita en», «publica en» |
| Cada escena tiene una acción física | Se abre, se congela, se prende, se derrite, se escribe, se quiebra |
| El cambio de escena nace de la acción | Pared de nieve, zambullida en el fuego, latigazo, hielo que revienta. Sin disolvencias |
| La orden a la IA es un papel escrito a mano | «Querido Santa: corta los silencios…» |
| El cierre se queda quieto | Llamada a la acción de 1,7 a 2 s, con la palabra en el mismo material del inicio |

**Medidas:** 1080×1920, textos entre y 270 y 1440, llamada a la acción entre x 64 y 940.

## Para otra campaña
Base: `proyectos/estaciones-bizzcut/versiones/navidad_v2_aprobada/fuente/`. No se edita: se copia.

1. **Historia y storyboard** de 6 a 8 cuadros. No se anima sin aprobación.
2. **Se cambian** el objeto guía, los materiales, los colores de mundo y el adorno. La estructura se queda.
3. **`tiempos.js`** manda: lo leen la imagen, los efectos y la música. A 120 pulsos por minuto, los golpes caen en múltiplos de 0,5 s.
4. **Fotos de control,** render y sonido: órdenes en el `LEEME.md` de la versión.

| Campaña | Objeto guía | Materiales de las letras |
|---|---|---|
| Año Nuevo | Reloj o copa | Chispas, oro, burbujas |
| San Valentín | Caja de bombones | Chocolate, pétalos, caramelo |
| Black Friday | Caja fuerte o etiqueta | Metal, neón, tinta |
| Aniversario | Torta | Crema, vela encendida, confite |

## Efectos que ya existen (`fuente/navidad/`)
| Efecto | Función |
|---|---|
| Letras que se arman copo a copo | `letraNieve` |
| Letras de carbón que se prenden y respiran | `lava` |
| Caja de regalo con tapa suelta y algo que sale de adentro | `regalo` |
| Consola que se descongela y se enciende por partes | `consolaV`; lo que pasa en su pantalla, `video` |
| Guirnalda que enciende cada bombillo | `guirnalda` |
| Carta que se escribe; tres resultados que saltan | escena F en `cuadro(t)`, `salidasV` |
| Barra de hielo que se agrieta y revienta | `barraV` |
| Paso de escena con pared de nieve | `ventisca` |
| Aro de humo, fuego o nieve; estallido | `aro`, `estalla` |
| Nieve, brasas que suben, luces desenfocadas | `nieva`, `ascuas`, `desenfoque` |
| Golpe de cámara; asentarse con rebote | `sacude`, `asienta`, `resorte` |
| Gorro, moño, pino, esferas, cursor | `piezas.js` |

## Sonido
- **Efectos reales del banco propio** (`sonido.py`): cada material suena a lo que es, en su fotograma.
- **Música original escrita para la pieza** (`musica.py`): los acentos caen con los cambios de escena y se agacha debajo de los efectos.
- **Un solo render y un solo archivo:** la imagen se renderiza una vez y el audio completo se une después sin recodificar. No se entregan versiones mudas ni sin música, salvo que las pidan.

## Lo que falló y no se repite
- Todo sale de `cuadro(t)`, sin azar por fotograma: el mismo segundo da siempre la misma imagen.
- Los lienzos van con `willReadFrequently`: en la GPU algunos perdían el dibujo y la tapa salía sin papel.
- El audio AAC va sin PNS: ese atajo cambia la nieve y el hielo por ruido.
