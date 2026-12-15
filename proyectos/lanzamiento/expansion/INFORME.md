# Informe · expansión del repo BizzCut

Rama `local/estaciones`. Sin commit ni push. Todo quedó en el computador.

## Qué hice

### 1. Siete estilos nuevos, sin 3D y sin personas
Cada uno en `kit/estilos/<estilo>/` con su CSS, su JS, sus fuentes (`fuentes/*.woff2`), `ejemplo_imagen.html` (1080×1350), `ejemplo_video.html` (1080×1920), `referencia.jpg` y `referencia_video.jpg` (tres momentos del video), y su ficha en `docs/estilos/<estilo>.md`.

| Estilo | Qué es | Ejemplo (negocio ficticio) | Video |
|---|---|---|---|
| `editorial-suizo` | Tipografía enorme, grilla, un solo color | Barro Lento, cerámica | 5 s |
| `papel-recortado` | Collage de cartulina, stop motion a 12 pasos | La Huerta de Lola, jugos | 5 s |
| `cuaderno-marcador` | Hoja cuadriculada, escrito y dibujado a mano | Verde Vivo, vivero | 6 s |
| `datos-historia` | Un gráfico que demuestra una frase | La Espiga, panadería | 6 s |
| `semitono-retro` | Afiche a dos tintas con trama | Café Cometa | 5 s |
| `interfaz-ampliada` | La pantalla del producto, con cámara y toque | Turnito, agenda de barbería | 6 s |
| `isometrico` | Maqueta que explica un recorrido | Envíos Colibrí | 6 s |

Base común en `kit/estilos/comun/`: `pieza.js` (línea de tiempo compatible con `render.js`, stop motion, azar con semilla, grano), `pieza.css` (tamaños y guía de zonas seguras), `gsap.min.js` y `LICENCIAS.md`.
Hice siete y no ocho: preferí dejar bien terminados estos.

### 2. Guía de decisión
`docs/cual-estilo.md` (62 líneas): por objetivo, producto, público y canal, con «cuándo NO usar 3D». La skill `crear-contenido` manda a leerla en su paso 2. Mecánica común de los siete estilos: `docs/06-piezas-html.md`.

### 3. Nueve skills nuevas (`.claude/skills/<nombre>/SKILL.md`)
`pieza-grafica`, `carrusel` (con `plantilla.html` de cinco láminas que funciona), `guion-video-corto`, `texto-publicacion`, `marca-cliente` (con `colores.py`, que mide los colores de un logo), `calendario-contenido`, `multiplicar-pieza`, `anuncio-pagado`, `historia-instagram`. Todas con pasos, ejemplo bueno y malo, y lista de revisión.

### 4. Revisión de lo que ya había (archivos que no creé y cambié)
- `.claude/skills/crear-contenido/SKILL.md`: reescrita. Ahora traduce el pedido a pieza, estilo y skill, y lista todas.
- `.claude/skills/reel-caso-cliente/SKILL.md`: los scripts iban sin ruta (`inventario.py`, `armar.py`…); ahora llevan `kit/herramientas/` y sus argumentos. «Dayanne» pasó a «quien pidió el reel».
- `.claude/skills/imagen-producto`, `imagen-temporada`, `promo-animada`, `reel-promo`, `tutorial-producto`, `video-producto`: comandos completos con la cola (`turno.sh`), rutas exactas de las muestras, cuándo conviene otra skill. `imagen-temporada` ya nombra la pieza aprobada `idea_ig.html`.
- `.claude/skills/revision-final/SKILL.md`: comandos de `revisar.py` y `ffprobe`, comparación con la referencia, regla de verdad y sección «Cuando la aprueban: congélala».
- `.claude/agents/`: dos nuevos (`estratega`, `disenador-grafico`); `director`, `artista-visual`, `animador-escenas`, `guionista-comercial` y `revisor-calidad` ahora conocen los estilos nuevos y la guía.
- `docs/estilos/reel-promo.md`: citaba `knowledge/recipes/`, que en este repo es `reel-studio/conocimiento/recipes/`.
- `AGENTS.md`, `CLAUDE.md`, `docs/experiencia.md`: ver punto 6.
- `proyectos/lanzamiento/REGISTRO.md`: añadí al final (sin reescribir) los siete ejemplos.

### 5. Banco de ideas
`docs/ideas/`: 72 ideas en seis archivos (comida y bebida, servicios locales, tiendas, profesionales, software, BizzCut), cada una con objetivo, gancho, qué se ve y estilo. Los datos que debe dar el cliente van entre corchetes; no hay cifras, precios ni testimonios inventados.

### 6. Documentación de entrada
- `AGENTS.md`: tablas «Qué pieza», «Antes y después de la pieza» y «Los estilos»; reglas de verdad, de la cola y de congelar lo aprobado.
- `CLAUDE.md`: decía «Hay siete» estilos y describía el repo solo como kit de reels; ahora lista los catorce, aclara dónde está reel-studio y las dos tablas de zonas seguras.
- `docs/experiencia.md`: «Cuándo no hace falta 3D», «Lo que costó en los estilos en HTML», «Los efectos de sonido que encantaron» y «Lo aprobado se versiona» (encargo del coordinador).

## Qué comprobé y cómo
- **Imágenes y momentos de video:** saqué fotos con `kit/herramientas/turno.sh foto node kit/herramientas/render.js … --fotos` y las miré a tamaño real, estilo por estilo, corrigiendo hasta que no quedó nada (titulares desbordados, íconos sobre texto, barras de SVG fuera de sitio, tejado tapado, tinta ilegible). Las `referencia.jpg` y `referencia_video.jpg` de los siete son de la última versión de cada fuente.
- **Render de video (versión final, después de la segunda pasada):** los siete pasaron por la cola y `render.js` verificó cada uno (H.264 High 4.0, yuv420p, BT.709); lo confirmé con `ffprobe` (1080×1920, 30 fps, fotogramas exactos). Tiempo por fotograma, todos por debajo de 1 s: editorial-suizo 0,28 s · papel-recortado 0,77 s · cuaderno-marcador 0,35 s · datos-historia 0,25 s · semitono-retro 0,61 s · interfaz-ampliada 0,29 s · isometrico 0,25 s.
- **Revisión de los siete mp4 por fotogramas:** de cada uno saqué con ffmpeg una hoja con dos fotogramas por segundo y la miré entera. Sin textos cortados ni pisados, todo dentro de la zona segura, último segundo quieto y legible en los siete. Nunca abrí un reproductor.
- **Una primera tanda** (suizo e isométrico, antes de las correcciones) sirvió para encontrar fallos: la tienda cruzaba el titular al caer, el círculo pisaba el pie y el botón final quedaba alto. Esos mp4 están en `/tmp/bizzcut-papelera/`.
- **Plantilla de carrusel:** renderizada (cinco láminas) y revisada en fila; la barra de continuidad coincide entre láminas.
- **`colores.py`:** probado con dos imágenes; devuelve los colores esperados con su porcentaje.
- **Flujo de `pieza-grafica` como IA nueva:** copié un ejemplo a `prueba_flujo/`, cambié rutas y texto siguiendo solo la skill y salió la imagen de 1080×1350 (`prueba_flujo/salida/pieza.jpg`). Es una prueba, no una pieza.
- **Rutas:** un script revisó todas las rutas entre comillas invertidas de skills, agentes, `AGENTS.md`, `CLAUDE.md`, fichas, guía e ideas: 0 rutas inexistentes. Las variables CSS y clases que citan las skills existen.
- **Sonido:** no hice audio y no puedo oír. Los ejemplos son mudos.

## Qué falta
- Los siete mp4 están en `proyectos/lanzamiento/expansion/salida/` y no van al repo. `render_ejemplos.sh` (misma carpeta) los rehace en un solo turno de cola si hace falta.
- No revisé a fondo `clase-con-apoyos` ni las skills de `challenge/` (fuera de mi carpeta).
- La licencia de GSAP la leí a través de un resumen automático de la página oficial, no del texto íntegro.

## Segunda pasada (correcciones pedidas por el coordinador)
- **Máscaras de texto:** `.pz-mascara` (en `kit/estilos/comun/pieza.css`) ahora lleva aire arriba y abajo; los titulares entran desde `yPercent: 150`. Quité el ajuste propio del suizo que lo pisaba. Revisé los siete estilos y la plantilla de carrusel: solo usan esa máscara suizo, datos, interfaz e isométrico; la plantilla no tiene máscaras. Comprobado con foto: «Llega hoy.» sale con la g y la y enteras. Anotado en `docs/06-piezas-html.md`, «Máscaras de texto».
- **Tachado suizo:** `Suizo.tachar` ya no recibe una barra puesta a mano: mide cada línea del titular (con la fuente cargada) y pone una barra por línea, en el centro de las mayúsculas. Comprobado con foto: tacha «MENOS» y «PANTALLA.» por el medio.
- **Cifras sin fuente:** corregido el ejemplo de `guion-video-corto` («se pone duro más rápido», sin «hasta tres días») y dos moldes de gancho con cifra. Repasé los ejemplos «bien» de las nueve skills y las 72 ideas: cambié el de `anuncio-pagado`, el calendario, la plantilla de carrusel («casi nadie lo logra…») y cuatro ideas, que ahora llevan `[n]` o piden el dato al negocio. El ejemplo de `texto-publicacion` conserva sus cifras, marcadas como datos del negocio ficticio.
- **Zonas seguras:** una sola tabla, la más conservadora (arriba 270, abajo 1440, derecha 940, izquierda 64), en `docs/06-piezas-html.md`. La citan `CLAUDE.md`, `docs/02-subtitulos.md` (le quité su copia), la skill `historia-instagram`, `pieza.css` (guías) y `pieza.js` (`Pieza.ZONA`). **Los siete videos de ejemplo se salían de esa zona y los recompuse:** suizo, datos, interfaz e isométrico por maqueta; papel, cuaderno y semitono con la función nueva `Pieza.encajar`. Comprobado con fotos con las guías pintadas, estilo por estilo. Las catorce referencias están regeneradas y miradas.
- **GSAP:** `kit/estilos/comun/LICENCIAS.md` dice la versión (3.14.2), el enlace oficial, la fecha de lectura (2026-12-15), qué permite, qué prohíbe y dos dudas sin resolver, sin interpretarlas a favor. La lectura se hizo con un resumen automático de la página: antes de vender hay que leer el texto completo.

## Qué debe decidir el dueño
1. **Aprobar o descartar cada estilo.** Están como propuestos; ninguno se marcó «aprobado».
2. **GSAP:** su licencia permite el uso gratuito, también comercial, pero no dice de forma expresa que se pueda redistribuir el archivo dentro de un producto que se vende, y prohíbe usarlo en herramientas para crear animaciones sin código que compitan con Webflow. No está resuelto si BizzCut cae ahí. Detalle y salidas en `kit/estilos/comun/LICENCIAS.md`. El mismo archivo está también en `challenge/kit/recursos/`.
3. **Fuentes:** todas OFL, salvo Permanent Marker (Apache 2.0). Tabla en `kit/estilos/comun/LICENCIAS.md`.
4. **Datos de ejemplo:** el gráfico de La Espiga lleva «Datos de ejemplo de un negocio ficticio». Si se usa para promocionar BizzCut, decidir si ese pie se queda así.
5. **Zonas seguras:** ya hay una sola tabla (270/1440/940/64). Queda un número distinto fuera de mi carpeta: `kit/herramientas/revisar.py` marca el límite de abajo en 1500, no en 1440.
6. **`prueba_flujo/`** y `render_ejemplos.sh` en mi carpeta: se pueden mover a la papelera cuando ya no sirvan.
7. **Commit:** nada está en git. Los archivos nuevos y cambiados salen con `git status`; `kit/herramientas/sonido.py` y `kit/sonidos/` aparecen modificados pero no son míos.
