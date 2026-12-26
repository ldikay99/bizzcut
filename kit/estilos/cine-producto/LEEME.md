# cine-producto · cómo se usa

Todo sale de **un archivo**, `proyectos/<p>/pieza.json`. Reglas y revisión: `docs/estilos/cine-producto.md`. Paso a paso: skill `reel-cine-producto`.

```bash
node kit/estilos/cine-producto/cine.mjs <orden> proyectos/<p>
```

| Orden | Qué hace | Queda en `salida/` |
|---|---|---|
| `nueva … --como clinica` | Crea el proyecto desde un ejemplo: `clinica`, `hamburguesa` o `casa` | |
| `revisa` | Errores, avisos y guion con segundos | `guion.md` |
| `fotos` `[--t 0.5,3] [--ancho 540]` | Fotogramas clave | `fotos_1.jpg` |
| `mide` | Cuánto tardará en este computador | |
| `borrador` `[--tramo 0-6] [--version v2b] [--sonido]` | Video chico, mudo. `--sonido`, solo si lo piden | `borrador_1.mp4` (con `--sonido`, también `.wav` y `.md`) |
| `sonido` `[--video borrador_2]` | Solo la mezcla. Con `--video`, se la pone a ese video sin repetir la imagen | `sonido_1.wav`, `.md`, o `borrador_3.mp4` |
| `siseo <video o audio>` | Mide si entre golpes queda siseo | |
| `final` `[--rapido] [--sonido]` | 1080×1920, 30 fps, mudo. `--sonido`, solo si lo piden. `--rapido` es para «etapas»: calcula a 720 y amplía, unas tres veces más corto y un poco menos nítido | `final_1.mp4` |
| `instala blender` · `instala sonido` | Una sola vez | |

Nunca pisa lo anterior: hace `_2`, `_3`…

**Versiones.** Cada video completo se copia además a `versiones/v1`, `v2`, `v3`… con el siguiente número libre, su `pieza.json`, `marca/` y `motor-usado/`. La fuente se copia al empezar, así que puedes seguir editando mientras calcula. `--version v2b` pone un número a mano y se niega si ya existe. Los tramos no crean versión. A git van las fuentes; los videos y audios, no.

`--cpu` dibuja «caidas» sin tarjeta gráfica. Con otros programas trabajando, `HILOS=3` limita Blender. `CICLOS=CPU` lo obliga a usar el procesador; sin eso elige solo: Metal en Mac con chip Apple; OptiX, CUDA, HIP u oneAPI en Windows y Linux; el procesador si no hay ninguna (también en Mac con Intel).

## Para los dos formatos
| Campo | Qué es |
|---|---|
| `formato` | `"caidas"` o `"etapas"` |
| `aviso` | Letra pequeña del cierre. Obligatoria si es un ejemplo: `"Negocio de ejemplo"` |
| `marca.nombre`, `marca.color` | Nombre del cierre y color de la luz (`"#12a594"`) |
| `marca.color_texto` | Color de la palabra clave, más claro para que se lea |
| `textos.inicio` · `cierre` · `accion` | Listas de líneas. Cada elemento es una línea. Lo que va entre « » sale en color |
| `sonido.sala` | `seco`, `mesa`, `sala`, `noche` o `calle` |
| `sonido.quita` · `sonido.sube` | `["papel"]` · `{"golpe": 2}` en dB. Sucesos: `golpe`, `golpe_final`, `papel`, `interruptor`, `enciende`, `fila`, `llega`, `desliza`, `levanta`, `luces` |

## caidas
| Campo | Qué es |
|---|---|
| `marca.logo` | `"marca/logo.png"` (o `.svg`) o `"icono:calendario"`. Con `fondo_logo` cambias el color de la cara y con `"logo_lleno": true` la llena |
| `marca.material` | Del bloque final: `vidrio`, `metal`, `madera`, `plastico`, `ceramica` |
| `objetos` | De 2 a 4: `palabra` (una), `dibujo` (archivo o `icono:…`), `color`, `material` |
| `tomas` | La solución. Cada una lleva `texto` y **una** de estas: `imagen`, `video` (con `desde` en segundos) o `lista`. Opcional: `dura`, `sitio` (`arriba` o `abajo`) |
| `lista` | Pantalla dibujada: `titulo` y hasta 5 `filas` de `[izquierda, texto, detalle, color]`. Con 3 o más, una llega a mitad de la toma y se ilumina: la última, o la que diga `llega` (1, 2…). Que sea la que cuenta el texto |
| `mesa.material` | `madera`, `madera-clara`, `negra`, o `"color"` con `mesa.color`. `"lapiz": false` lo quita |
| `maqueta` | El resultado que se levanta al final: `"local"` (dos pisos con tu logo), `"casa"` (con piscina), `{ "modelo": "marca/x.glb" }` o `{ "piezas": […] }` con tus piezas |
| `hoja` | `dibujo`: `semana`, `lista` o `cuadricula`; o `imagen` propia (un menú, un plano, una factura en blanco) |

**Piezas de una maqueta.** Copia `maquetas/local.json` y cámbialo. Cada pieza: `forma` (`caja`, `techo`, `cilindro`, `esfera`, `arbol`), `tam` [ancho, fondo, alto] o `radio` y `alto`, `pos` [derecha, hacia la cámara, altura], `color` (también `"marca"`) y `material` (`mate`, `piedra`, `madera`, `metal`, `plastico`, `planta`, `agua`). `"luz": true` la vuelve ventana que se enciende, `"dibujo": "logo"` un letrero y `"brilla": true` una lámpara. Cabe en 3,5 de ancho, 2,7 de fondo y 1,75 de alto. En un `.glb` se encienden los materiales con emisión.

Imágenes y videos de las tomas: verticales, 1080×1920. Si no lo son, se recortan por el centro. Iconos disponibles: carpeta `iconos/`.

## etapas
`etapas` es una lista. Cada una tiene `texto` (la primera no: ahí va el gancho) y `piezas`, que se apilan solas en el orden escrito.

| Campo de la pieza | Qué es |
|---|---|
| `forma` | `caja` (`tam` [ancho, fondo, alto]), `cilindro` y `domo` (`radio`, `alto`), `esfera` (`radio`, `escala`), `lamina` (`radio`, `alto`, `ondas`, `amplitud`, `lados`, `caida`), `techo` (`tam`), `torno` (`perfil` de puntos [radio, altura]), `tubo` (`puntos`), `modelo` (`modelo`: archivo `.glb`, `escala`) |
| `material` | `pan`, `carne`, `blando`, `madera`, `metal`, `vidrio`, `plastico`, `piedra`, `ceramica`, `carton`, `tela`, `liquido`, `luz`, o uno tuyo |
| `entra` | `cae` (lo normal), `sube`, `crece`, `desliza` o `enciende`. Lo que se enciende (una ventana, un letrero) ya está ahí, apagado, desde el final de la etapa `aparece` |
| `peso` | De 0,1 a 1,4: cuánto sacude y cuánto suena |
| `t` | Segundo dentro de la etapa en que toca. Sin él, van seguidas |
| `pos` | `[x, y]` la mueve; `[x, y, z]` la pone a esa altura y la saca de la pila. `giro` en grados |
| `repite` | `{ "n": 3, "modo": "circulo", "radio": 1 }`, `fila` (`paso`) o `regado` (`radio`, `domo`) |

`materiales` cambia o crea materiales: `{ "queso": { "receta": "goma", "color": "#e8930c", "fisico": "blando" } }`. Recetas: `mate`, `goma`, `plastico`, `brillante`, `metal`, `cromo`, `vidrio`, `madera`, `luz`. `fisico` dice cómo rebota y a qué suena. Para que comida, tela o madera no parezcan de plástico: `tostado` (color de la parte de arriba), `manchas` (0 a 1), `relieve` (0 a 1) y `relieve_esc` (más alto, más fino).

`escena`: `mesa` (`madera`, otro material o `nada`), `color_mesa`, `fondo`, `horas` (`["mañana", "tarde", "noche"]`), `luz` (1 es lo normal), `exposicion` y `camara` (lista de `[segundo, giro°, altura°, distancia, mira]`; sin ella, da la vuelta sola y vuelve al inicio).

Los tamaños son relativos: la cámara encuadra sola. Un modelo `.glb` tiene que ser tuyo o tener licencia que permita usarlo.

## Por actualizar
Dos cosas siguen en revisión y se cambiarán aquí cuando se aprueben, sin tocar los `pieza.json` existentes: el **sonido** (`sonido/recetas.json` y qué acciones suenan, en `motor/guion.js`) y el **movimiento de «etapas»** (`etapas/etapas.py`).

## Licencias
three.js (MIT), iconos Lucide (ISC y MIT) y Plus Jakarta Sans (OFL): `vendor/three/LICENSE`, `iconos/LICENSE` y `kit/estilos/comun/LICENCIAS.md`. Los sonidos no van en el repo.
