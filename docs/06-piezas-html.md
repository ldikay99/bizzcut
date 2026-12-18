# Piezas en HTML: cómo se arman los estilos nuevos

Vale para `editorial-suizo`, `papel-recortado`, `cuaderno-marcador`, `datos-historia`, `semitono-retro`, `interfaz-ampliada` e `isometrico`. Cada uno vive en `kit/estilos/<estilo>/` y trae su CSS, su JS, sus fuentes, un `ejemplo_imagen.html`, un `ejemplo_video.html` y dos referencias (`referencia.jpg`, `referencia_video.jpg`).

## La pieza mínima
Crea la página **dentro de `proyectos/<p>/`** y enlaza el kit con rutas relativas (`../../kit/estilos/...`). Copia un `ejemplo_*.html` del estilo y cambia el contenido.

```html
<link rel="stylesheet" href="../../kit/estilos/comun/pieza.css">
<link rel="stylesheet" href="../../kit/estilos/<estilo>/<estilo>.css">
<div data-composition-id="mi-pieza" data-width="1080" data-height="1920" data-duration="5"> … </div>
<script src="../../kit/estilos/comun/gsap.min.js"></script>
<script src="../../kit/estilos/comun/pieza.js"></script>
<script>
  const tl = gsap.timeline({ paused: true });
  // … tl.fromTo(...), tl.set(...)
  Pieza.registrar(tl);            // siempre la última línea
</script>
```

- Las fuentes del CSS se cargan con rutas relativas al CSS: no hay que copiarlas.
- Si la página fabrica cosas al cargar (texturas, tramas, medidas de texto), envuelve todo en `document.fonts.ready.then(() => { … })`.
- Tamaños que ya trae `pieza.css`: 1080×1920 (reel, historia), 1080×1350 (post y carrusel), 1080×1080, 1920×1080.

## Lo que da `comun/pieza.js`
| Función | Para qué |
|---|---|
| `Pieza.registrar(tl, { pasos, cuadro })` | Entrega la línea de tiempo a `render.js`. `pasos: 12` la hace avanzar a saltos (stop motion). `cuadro: t => …` se llama en cada fotograma, para números que corren o canvas |
| `Pieza.azar(semilla)` | Azar repetible. **Nunca `Math.random`** |
| `Pieza.grano(lado, { fuerza, fibras })` | Textura de papel, fabricada una vez al cargar |
| `Pieza.partir(el)` | Parte un texto por sus `<br>` en líneas con máscara, para revelarlas |

Abierta en un navegador, la página se reproduce en bucle y se ajusta a la ventana. Con `#t=2.5` al final de la dirección queda quieta en ese segundo. Para ver la zona segura, añade `class="pz-guias"` a la raíz (y quítala antes de renderizar).

## Reglas del movimiento
- Todo va en **una** línea de tiempo GSAP pausada. Sin `tl.call`, `onUpdate`, `setTimeout`, `@keyframes`, `transition` ni `Math.random`: `render.js` salta de fotograma en fotograma y esas cosas no se ejecutan.
- Dentro de un SVG se animan **atributos** (`attr: { y, height, r }`), no `scale`: una escala sobre un `<rect>` lo saca de su sitio.
- Lo pesado se fabrica al cargar, nunca por fotograma. Un fotograma no debe tardar más de 1 s.
- Termina la línea con `tl.set({}, {}, <duración>)` para que dure exactamente lo que dice `data-duration`.

## Sacar la imagen
```bash
kit/herramientas/turno.sh foto node kit/herramientas/render.js proyectos/<p> pieza.html - --cpu --fotos 0.5 --carpeta proyectos/<p>/salida/fotos
ffmpeg -v error -y -i proyectos/<p>/salida/fotos/f001_0.5s.png -q:v 2 proyectos/<p>/salida/pieza.jpg
```
Sale del tamaño exacto de `data-width` × `data-height`. Usa una carpeta de fotos nueva cada vez: la hoja de contacto junta todo lo que encuentre.

## Sacar el video
```bash
# 1. fotos de control en cada cambio y en el último fotograma
kit/herramientas/turno.sh foto node kit/herramientas/render.js proyectos/<p> pieza.html - --cpu --fotos 0.5,1.5,3,4.9 --carpeta proyectos/<p>/salida/fotos_v1
# 2. render (es una cola: espera su turno)
kit/herramientas/turno.sh video node kit/herramientas/render.js proyectos/<p> pieza.html proyectos/<p>/salida/pieza.mp4 --cpu --workers 1
```
`render.js` comprueba solo el formato (H.264 nivel 4.0, yuv420p, BT.709, fotogramas exactos) y falla si no cumple. Por defecto sale a 30 fps; con `--fps 60` pide 60 instantes reales y el nivel pasa a 4.2. Tiempos y opciones: `docs/08-herramientas.md`.

## Zonas seguras
**Esta es la única tabla del repo.** Los demás documentos, las skills y el código la citan; si cambia, cambia aquí.

En 9:16 (1080×1920) la interfaz de Reels, TikTok, Shorts e historias tapa parte del cuadro. Vale para todo: con persona o sin ella, reel o historia.

| Borde | Qué lo tapa | Límite |
|---|---|---|
| Arriba | nombre, pestañas, barra de avance | nada importante por encima de **y = 270** |
| Abajo | usuario, descripción, música, caja de respuesta | nada importante por debajo de **y = 1440** |
| Derecha | me gusta, comentarios, compartir | nada importante a la derecha de **x = 940** |
| Izquierda | borde | margen de **64 px** |

Zona útil: de (64, 270) a (940, 1440), es decir 876×1170 px. Fondos, texturas y adornos sí pueden salirse; texto, logo, datos y la llamada a la acción, no.

| Otro formato | Deja libre |
|---|---|
| Post o carrusel 4:5 (1080×1350) | 60 px por lado; en la cuadrícula del perfil se ve el centro 1080×1080 |
| 16:9 (1920×1080) | 5 % por lado (96 px a los lados, 54 arriba y abajo) |

Cómo se aplica:
- `class="pz-guias"` en la raíz pinta la zona prohibida para verla en las fotos de control (quítala antes del render).
- `Pieza.ZONA` trae esos cuatro números y `Pieza.encajar(raiz, caja)` mete un diseño entero en la zona: el fondo queda a sangre y el contenido se escala y se centra. Así lo hacen `papel-recortado`, `cuaderno-marcador` y `semitono-retro`.
- En los estilos de maqueta (`editorial-suizo`, `datos-historia`) la clase `zona-ig` ya trae los márgenes.
- En reels con persona, `kit/estilos/caso-cliente/caso.js` (`CC.ZONA`) recoloca los subtítulos con estos mismos límites, y `kit/herramientas/revisar.py --zonas` los marca en rojo.

Estos límites son los más conservadores que había en el repo (antes convivían 220/350/120 y 270/1440/940). Son un margen de trabajo, no una medida oficial de ninguna plataforma: las interfaces cambian.

## Máscaras de texto: aire arriba y abajo
Un titular que entra «desde su máscara» (`Pieza.partir`) vive dentro de una caja con `overflow: hidden`. Si la caja mide justo la línea, corta las tildes de las mayúsculas y la parte baja de la g, la y, la p, la q y la j.
- `.pz-mascara` ya trae relleno (0,12 em arriba y 0,26 em abajo) compensado con margen negativo: no lo quites ni lo pises desde el CSS del estilo.
- Por ese relleno, la línea tiene que arrancar más lejos: `yPercent: 150`, no 100 ni 120.
- Cualquier otra máscara de texto (un `clip-path`, un contenedor con `overflow: hidden`) necesita el mismo aire.
- Se comprueba con una foto del titular quieto, ampliada, y con un texto que tenga descendentes («Llega hoy.» los tiene; «BARRO.» no).
- Lo que mide texto (anchos, centros de línea) se hace dentro de `document.fonts.ready`: antes, la fuente de reemplazo da otras medidas.
