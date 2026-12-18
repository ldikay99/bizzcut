# Imágenes: composición + look + material

Las piezas se parecían porque cada estilo tenía **un** ejemplo y todos ponían lo mismo en el mismo sitio: titular arriba a la izquierda, dibujo en medio, pie abajo. Cambiar el color no cambia eso. Aquí se deciden tres cosas por separado.

| Decisión | De dónde sale | Dónde está |
|---|---|---|
| **Composición:** dónde va cada cosa | De qué manda: la foto, la palabra, los datos o el objeto | `kit/imagenes/imagen.css` (12) |
| **Look:** letra, color, textura | Del carácter del negocio y del momento | `kit/imagenes/looks.css` (7) |
| **Material:** foto, recorte o nada | De lo que la persona tiene de verdad | `kit/imagenes/foto.py` |

Mira `kit/imagenes/referencia.jpg`: las doce composiciones, una por pieza. Código de cada una en `kit/imagenes/ejemplos/`.

## Elige la composición por lo que manda
| Manda… | Composición | Qué necesita | No la uses si |
|---|---|---|---|
| Una **foto** buenísima | `k-abajo` (texto al pie), `k-cruce` (titular partido en dos esquinas) | Foto grande, con una zona tranquila para la letra | La foto es chica o está llena de cosas |
| Una **foto vertical** y una frase | `k-columna` (mitad y mitad; `.der` la invierte) | Titular que aguante un ancho angosto | Alguna palabra es larguísima |
| Una **palabra** | `k-gigante` (la palabra se sale y el objeto la pisa) | Palabra de 3 a 7 letras y un recorte PNG | Es una frase |
| Una **frase corta** con foto | `k-franja` (banda de borde a borde), `k-vertical` (el titular trepa) | Foto apaisada (franja) o vertical | En `k-vertical`, más de 18 letras |
| Un **objeto** solo | `k-vacio` (objeto chico, mucho aire) | Un recorte limpio | Hay que dar cuatro datos |
| **Datos:** menú, horario, precios | `k-ficha` | De 3 a 7 filas | Un solo dato: usa `datos-historia` |
| **Varias fotos** | `k-mosaico` | 3 o 4 fotos con luz parecida | Las fotos no tienen nada que ver |
| Un **retrato** o pieza central | `k-marco` (texto por los cuatro bordes), `k-centro` | Sujeto centrado | El texto de los lados es imprescindible |
| Nada en especial | `k-esquina` | | **Es la de siempre: solo si ninguna otra sirve** |

## Elige el look por el carácter
| Look | Se siente | Va con | No va con |
|---|---|---|---|
| `e-cine` | Fotograma de película | Comida con fuego, retratos, deporte, estrenos | Fotos claras y planas |
| `e-revista` | Página impresa, cercana y con criterio | Decoración, adopciones, libros, viajes, historias | Ofertas a gritos |
| `e-lujo` | Silencio | Joyería, perfume, objetos de diseño, bodas | Descuentos, humor |
| `e-brutal` | Cartel pegado en la pared | Comida callejera, música, ropa, jóvenes | Salud, legal, luto |
| `e-noche` | Luces de club | Conciertos, bares, eventos nocturnos | Cualquier cosa de día |
| `e-expediente` | Papel encontrado en un cajón | Suspenso, terror, historia, pódcast, archivo | Vender un producto |
| `e-limpio` | Tienda ordenada | Catálogo, menús, servicios, apps | Cuando hace falta emoción |

El color **no** viene con el look: `--fondo`, `--tinta` y `--acento` se cambian en cada pieza con los de la marca. El mismo `e-brutal` en amarillo o en naranja parecen dos campañas.

**Lo oscuro** (`e-cine`, `e-noche`, parte de `e-expediente`) se usa cuando el tema lo pide o la persona lo pide. No es el punto de partida.

¿Y los estilos gráficos (`editorial-suizo`, `cuaderno-marcador`, `semitono-retro`…)? Siguen igual para piezas **dibujadas o escritas**. Estos looks son para piezas **con foto o recorte**. Al usar un estilo gráfico, cambia también su disposición: su ejemplo es una posibilidad, no la plantilla.

## La página
```html
<link rel="stylesheet" href="../../kit/imagenes/imagen.css"><link rel="stylesheet" href="../../kit/imagenes/looks.css">
<style>.im { --fondo: #1f4f7a; --foco: 50% 30% } .im .titular { font-size: 120px }</style>
<main class="im f-4x5 k-abajo e-cine" data-grano=".1">
  <figure class="visual"><img src="foto.jpg" alt=""></figure>
  <p class="marca">…</p> <h1 class="titular">…</h1> <p class="apoyo">…</p> <p class="datos">…</p> <p class="cta">…</p>
</main>
<script src="../../kit/imagenes/imagen.js"></script><script>window.LISTO = Imagen.listo();</script>
```
- Formatos: `f-4x5` (feed), `f-9x16` (historia; ya deja libres las zonas que tapa la app), `f-1x1`, `f-16x9`.
- Todo hijo es opcional. Si un texto no aporta, se quita.
- `data-ajustar="ancho"` agranda la letra hasta llenar su hueco (tope en `--tope`). `data-sale` avisa que ese texto se sale a propósito.
- Los cambios de la página llevan `.im` delante (`.im .titular`), o el look los pisa.
- `--foco` mueve el encuadre de la foto; `--velo` oscurece donde va la letra.
- Las composiciones son un punto de partida: mueve, gira y cambia proporciones. Una pieza idéntica al ejemplo es una pieza sin terminar.

## Sacarla y revisarla
```bash
node kit/imagenes/imagen.mjs --reciente                          # qué se usó en las últimas piezas
node kit/imagenes/imagen.mjs proyectos/<p>/pieza.html            # → proyectos/<p>/salida/pieza.jpg, en segundos
```
Avisa de texto cortado, encimado o fuera de zona, letra chica, poco contraste, foto agrandada de más y composición repetida. **No ve si está bonita:** mira la imagen completa, ampliada por partes, y `salida/_mini.jpg` (tamaño celular).

## Que no salgan todas iguales
1. **Nunca la misma composición dos veces seguidas** para una marca, salvo que sea una serie. El comando lo avisa.
2. **Entre dos piezas seguidas cambian al menos dos de tres:** composición, look y color de fondo. La marca se reconoce por el logo, el tono y uno de sus colores, no por repetir la plantilla.
3. **Cambia también quién habla:** una afirmación, una pregunta, una orden, un dato, una frase del cliente. Tres titulares de «dos palabras, punto» seguidos ya son una fórmula.
4. **Antes de construir, descarta la primera idea** si es la que se le ocurriría a cualquiera: la taza humeante para el café, el cohete para el negocio que crece.
