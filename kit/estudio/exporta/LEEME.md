# Exporta: del lienzo al MP4, sin capturar la pantalla

Vale para cualquier página que cumpla `kit/estudio/CONTRATO.md`. Las rutas de página se cuentan desde la raíz del repo. Si tus proyectos viven en otra carpeta, ponla en la variable `EXPORTA_RAIZ` y pasa la ruta completa de la página.

```js
import { exportar, cuadros, evaluar, medir, cerrar } from './exporta/index.mjs';
```

| Función | Qué hace |
|---|---|
| `exportar(trabajos, opciones)` | Saca uno o varios videos a la vez. Devuelve un resultado por trabajo, en el mismo orden |
| `cuadros(pagina, consulta, [segundos], { ancho, tipo })` | Imágenes de esos segundos: `[{ t, ancho, alto, tipo, datos }]`; `datos` es un Buffer PNG, o JPEG con `tipo: 'image/jpeg'` |
| `evaluar(pagina, consulta, expresion)` | Evalúa la expresión con la página ya lista y devuelve el dato: `'pieza.escenas'`, `'pieza.revisa()'` |
| `medir()` | Compara los caminos en este computador y guarda el mejor en `~/.cache/bizzcut/exporta.json`. Tarda de medio minuto a dos |
| `cerrar()` | Opcional: cierra Chrome ya. Si no se llama, se cierra solo a los 1,5 s sin uso |

## exportar
```js
const [a, b] = await exportar([
  { pagina: 'proyectos/x/pieza.html', consulta: { estilo: 'A', formato: '9x16', escala: 1 }, salida: 'proyectos/x/salida/final.mp4' },
  { pagina: 'proyectos/y/pieza.html', consulta: { formato: '16x9' }, salida: 'proyectos/y/salida/borrador.mp4', tramo: [3, 8], calidad: 'borrador' },
]);
a.salida;   // ruta real: si final.mp4 ya existía, es final_2.mp4, final_3.mp4…
```

| Campo del trabajo | Qué es |
|---|---|
| `pagina`, `salida` | Obligatorios. El tamaño del video es el del lienzo (medidas pares) |
| `consulta` | Lo que va en la dirección: `estilo`, `formato`, `escala`… |
| `tramo` | `[3, 8]` o `'3-8'`, en segundos |
| `fps` | Si falta, el de `pieza.fps` |
| `calidad` | `'final'` (por defecto, liviana), `'maxima'` (de 4 a 5 veces más pesada, para archivar o volver a editar), `'borrador'` o un número como el CRF de x264 |
| `audio` | Archivo de audio opcional. Sin él, el video sale mudo |

| Opción | Qué es |
|---|---|
| `simultaneos` | Tramos a la vez. Si falta, se calcula (ver «Cómo se reparte») |
| `camino` | Obliga a usar uno: `web`, `hardware`, `puente` o `crudo` |
| `cpu` | `true`: Chrome no usa la tarjeta gráfica. También con la variable `EXPORTA_CPU=1` |
| `alAvanzar` | Función con `{ hechos, total, porSegundo, faltan, segundos, activos, videos, fin }`; `faltan`, en segundos; `null` para no mostrar nada |
| `segundosPorCuadro` | Tope de un cuadro antes de reiniciar su página: 60 |
| `alReintentar` | Función con `{ pagina, segundo, intento, motivo }`. Si falta, se avisa en la terminal |

Si un video falla, los demás terminan. Al final se lanza un `ErrorExporta` con la causa y el arreglo en `message`, y todos los resultados en `error.resultados`.

Variables: `EXPORTA_RAIZ` (carpeta de proyectos fuera del repo), `CHROME`, `FFMPEG` y `FFPROBE` (rutas), `ESPERA` (segundos de paciencia), `EXPORTA_DETALLE=1` (anota cuándo termina cada paso), `EXPORTA_SIN_CACHE=1` (compila los sombreadores de cero).

## Cómo viaja un cuadro
1. La pieza dibuja. La tarjeta gráfica convierte el lienzo a I420 BT.709 con nuestra propia cuenta, para que el color no dependa del codificador.
2. WebCodecs lo comprime **dentro de Chrome**, casi sin pérdida, y a Node solo llega el H.264.
   - En `final`, ffmpeg lo deja liviano con x264 mientras se sigue dibujando. `maxima` y `borrador` se guardan tal como salen de Chrome.
3. ffmpeg une los tramos sin tocar la imagen, pone las etiquetas de color y el índice al principio. Después se verifica y se guarda con un nombre libre.

| Camino | Cuándo se usa |
|---|---|
| `web` | El normal: H.264 por procesador |
| `hardware` | H.264 con la tarjeta. Solo si `medir()` vio que aquí gana por más de un 15 % sin perder calidad |
| `puente` | Chromium sin H.264: VP9 casi sin pérdida, y ffmpeg lo pasa a H.264 |
| `crudo` | Último recurso: cuadros sin comprimir a ffmpeg |

En `puente` y `crudo`, ffmpeg usa libx264, o `h264_nvenc`, `qsv`, `videotoolbox`, `amf` o `vaapi` si `medir()` lo probó y fue más rápido.

### Peso de `final`
x264 con CRF 20. Las tres plantillas completas, 1080×1920, recomprimidas con ese ajuste desde su versión pesada (la que hoy da `maxima`):

| Plantilla | Antes | Ahora | VMAF frente a la pesada (peor cuadro) |
|---|---|---|---|
| tienda-en-linea, 27 s | 32,0 MB | **7,2 MB** | 97,4 (95,2) |
| salon-de-belleza, 29 s | 38,0 MB | **8,3 MB** | 97,6 (95,3) |
| taller-de-confianza, 30 s | 55,0 MB | **11,1 MB** | 97,2 (93,2) |

- Contra una copia sin pérdida, en 2 s de cada una: 96,8, 96,3 y 95,4. La versión pesada daba 97,9, 97,1 y 96,6.
- **Bandas:** se miraron a tamaño real cuadros de las tres, con sus degradados y sombras, y no se ve diferencia con la pesada. VMAF casi no las castiga: si cambias el ajuste, míralas.
- **Por qué no basta con bajarle los Mb/s a Chrome:** a 5 Mb/s pesa de 1,6 a 2,8 veces lo que x264 y deja bloques a la vista en el fondo violeta.
- CRF 22 y 24 pesan de 20 a 45 % menos, pero en el taller bajan de 95.

### Antes y después, 26 de diciembre de 2026
El mismo portátil (Core Ultra 7 155U, gráfica integrada), Windows 11, **con otros programas exportando a la vez**: los tiempos absolutos son altos y varían hasta el doble; lo que vale es la comparación, siempre alternada. Mediana si hubo tres corridas, promedio si hubo dos, y el dato solo si hubo una de cada versión.

| `final`, 1080×1920 | Tramo | Antes | Ahora | ms por cuadro |
|---|---|---|---|---|
| `fuego-que-pasa-la-pagina` (página propia) | 3-6 s | 126,3 s | **53,1 s** | 1288 → 426 |
| `editar-videos` (página propia) | 12-15 s | 47,3 s | **35,4 s** | 437 → 298 |
| `editar-videos` | 1-2 s | 25,0 s | **20,4 s** | 588 → 300 |
| `lo-mismo-todo-el-dia` (página propia) | 2-5 s | 23,3 s | **19,3 s** | 152 → 120 |
| `tienda-en-linea` (motor) | 4-7 s | 19,4 s | **16,9 s** | 139 → 112 |
| `taller-de-confianza` (motor) | 8-11 s | 22,9 s | **19,8 s** | 167 → 137 |
| `anuncio-en-minutos` (ligera) | 4-6 s | 27,4 s | 28,0 s | sin cambio |

| Orden | Pieza | Antes | Ahora |
|---|---|---|---|
| `borrador` | fuego, 3-6 s | 134,0 s | **52,9 s** |
| | editar-videos, 12-15 s | 19,6 s | **12,5 s** |
| | tienda-en-linea, 4-8 s | 16,0 s | **14,1 s** |
| `variantes` | tienda-en-linea | 16,1 s | **10,7 s** |
| | lo-mismo-todo-el-dia | 17,0 s | **12,4 s** |
| | editar-videos | 28,4 s | **23,7 s** |
| `hoja` | lo-mismo-todo-el-dia | 21,3 s | **14,5 s** |
| | editar-videos | 27,2 s | **21,0 s** |
| | tienda-en-linea | 11,3 s | **9,6 s** |
| | se-construye | 20,2 s | **17,0 s** |
| | anuncio-en-minutos | 9,5 s | 8,1 s, dentro de lo que varía |
| | fuego | de 30 a 49 s | de 29 a 65 s: sin mejora |

- **Las sombras eran de 60 a 85 % del dibujo en las escenas 3D del motor.** Cuando la sombra está muy abierta se lee ahora de una copia reducida del mapa (`conRebajas`, en `escena/tres.js`).
- **Página propia:** `editar-videos` sumaba 40 fotos por cuadro y la caja de `fuego`, 80. Ahora van según lo que se mueve (`escena/pasadas.js`).
- **Hojas:** los sombreadores compilados pasan de una corrida a la siguiente (`sombreadores/`, dentro de `bizzcut-exporta`; hasta tres juegos, y si uno pasa de 96 MB no se guarda). Se mueven, no se copian: con antivirus, copiarlos tardaba de 3 a 5 s, más que la ganancia. `EXPORTA_SIN_CACHE=1` lo apaga. La primera hoja de una pieza, sin nada guardado, no gana esta parte.
- **Calidad:** cuadros sueltos, SSIM de 0,992 a 1,000 contra la versión anterior; en los videos, el peor cuadro quedó en 0,968, en un cruce rápido donde antes se veían ocho copias y ahora el desenfoque sale liso.
- **Lo que no mejoró:** `se-construye` al exportar (casi todo va con sus 10 pasadas mínimas, y con 8 el pasto cambia), `anuncio-en-minutos`, y la hoja de `fuego`, que simula la quema desde el principio para llegar a cada foto.

### Mediciones
Velocidades tomadas sin el paso a x264, o sea con lo que hoy es `maxima`. Ese paso toma unos 20 ms por cuadro con el procesador libre y va a la vez que el dibujo; con él, `tienda-en-linea` completa (27 s, 809 cuadros, 1080×1920) sale en **74,0 s**, y `salon-de-belleza` y `taller-de-confianza` juntas (29,9 y 28,7 s) en 214,6 s. Una corrida de cada una, con las plantillas ya corregidas: no es la misma carga que en las cifras de abajo.

26 de diciembre de 2026. Intel Core Ultra 7 155U con gráfica integrada, Windows 11, 1080×1920, con el equipo casi libre: procesador al 31 % en reposo y de 13 a 17 GB libres. Calidad contra una referencia sin pérdida.

| Camino (`medir()`, dos vueltas en los dos primeros) | ms por cuadro | SSIM | Mb/s |
|---|---|---|---|
| **`web`** | **9,1 y 12,4** | 0,9957 | 7,1 |
| `hardware` (Intel) | 17,7 y 21,1 | 0,9968 | 3,5 |
| `puente` con libx264 | 35,1 | 0,9970 | 5,5 |
| `crudo` con libx264, CRF 16 | 129,9 | 0,9978 | 3,2 |

De archivo a archivo, con ffmpeg solo: libx264, 30,8 ms; h264_qsv, 50,7 ms.

| El mismo video de 4 s, de principio a fin, abriendo Chrome | Tres vueltas alternadas | Procesador |
|---|---|---|
| `render.js` (captura de pantalla) | 24,8 · 15,6 · 15,7 s | 68-74 % |
| **Este exportador** | **7,4 · 7,0 · 5,7 s** | 58-64 % |

Con otros programas exportando a la vez (procesador al 77-86 %), `web` tardó casi siempre de 26 a 47 ms por cuadro y `crudo`, de 341 a 416.

- **Calidad en VMAF:** `web` 99,1 en la escena de prueba y 98,4 en una plantilla real (SSIM 0,9955); x264, 98,8 en la de prueba. Con grano fino en movimiento, lo más difícil, `web` a 40 Mb/s da 99,6 con PSNR 39,0, y x264 a 36,5 Mb/s, 99,9 con 43,4. No se ve la diferencia, pero x264 comprime mejor: `web` pesa de 2 a 2,5 veces más.
- **Por qué no salen los cuadros crudos:** pasar 3 MB de Chrome a Node costó de 180 a 320 ms con el equipo cargado, por HTTP, WebSocket o la tubería de Chrome. Entre dos programas Node, 11 ms.
- **En piezas 3D pesadas manda la escena.** `porCuadro` lo dice: `grafica` + `copia` es esperar a la tarjeta (la copia sola cuesta unos 13 ms; si sale más, está haciendo cola), `codifica` y `envia` son nuestros.

## Cómo se reparte
- Un solo Chrome, con una pestaña por tramo. Cada video se parte en tramos de 4 s, y un puesto libre va al video con menos puestos: avanzan todos.
- **Se mide mientras corre.** Un video empieza con una página. Si espera a la gráfica más de 60 ms por cuadro, y más del doble de lo que trabaja el procesador, se queda en una: otra no la acelera. Si no, usa 2, o las que `medir()` vio que convienen.
- Tope total: uno por cada tres núcleos, dividido entre los exportadores abiertos en otras terminales, sin tocar una reserva de 1,5 GB. Se recalcula cada segundo: si la memoria baja, no se abre otro, y sobran puestos al acabar su tramo.

| Videos de 4 s, Chrome ya abierto | Uno tras otro | A la vez | Procesador, a la vez | Memoria libre mínima |
|---|---|---|---|---|
| 1 | 2,0 · 2,1 · 2,5 s | | 43-58 % | 16,0 GB |
| 2 | 6,3 · 4,7 · 5,5 s | **3,9 · 3,9 · 4,0 s** | 50-62 % | 15,8 GB |
| 4 | 10,2 · 17,5 · 12,1 s | **6,1 · 7,2 · 9,2 s** | 61-75 % | 14,1 GB |

Un solo video de 16 s: 6,3 s con una página, 5,4 y 4,9 con dos, 5,3 y 4,9 con cuatro. Por eso aquí se queda en dos.

**La ventaja de sacar varios a la vez es de las escenas ligeras.** En las 3D manda la gráfica: una plantilla completa (809 cuadros) tardó 89,2 s, y dos a la vez, 178,4, lo mismo que seguidas. Aun así salen con una sola orden y sin vigilar. Para que tarden menos hay que aligerar la escena: con el sombreado nuevo, 3 s de `tienda-en-linea` y 3 s de `taller-de-confianza` a la vez bajaron de 47,1 a 39,0 s (dos corridas de cada una), pero siguen costando lo mismo que seguidos.

## Si algo falla
- **Nada se queda esperando.** Un cuadro que pasa de 60 s reinicia esa página y se sigue desde ahí, sin repetir lo hecho (en `puente` y `crudo` se repite el tramo). Si ni la pestaña responde, se reinicia Chrome. Tres fallos seguidos en el mismo punto detienen ese video y se dice cerca de qué segundo fue.
- Si se cae Chrome, cada tramo se retoma donde iba. Un error en el código de la página no se repite: se explica.
- El avance muestra cuadros, porcentaje, ritmo y tiempo restante: en la terminal, sin parar; en un registro, cada 5 s.
- Con Ctrl+C se cierra lo abierto y se borra su carpeta temporal. Si matan el programa de golpe, Chrome se cierra solo, pero queda una carpeta en `bizzcut-exporta`, dentro de la carpeta temporal del sistema. No se borra sola: puede haber otra corrida usando las de al lado.

## Límites conocidos
- Dibujar es idéntico byte a byte dentro de una página, en cualquier orden. Entre dos páginas, en 3D, algunos cuadros cambian en unas decenas de píxeles, 1 o 2 niveles de 255: redondeo de la tarjeta, no se ve. El H.264 por procesador de Chrome no: varía un poco (el peor cuadro, 52 dB entre dos corridas). `hardware`, `puente` y `crudo` salieron idénticos.
- Colores: diferencia máxima de 3 sobre 255 en doce colores conocidos.
- En los prototipos, con el equipo muy cargado, algunas corridas de `web` se pausaron varios segundos al enviar, sin causa encontrada. No se ha vuelto a ver; si pasa, el tope de 60 s lo recupera.
- **Sin probar:** NVIDIA, AMD, Edge, Brave y un Chromium que de verdad no traiga H.264 (`puente` se probó obligándolo). Tampoco hay prueba con la memoria realmente agotada; el cálculo sí tiene prueba.

### Linux y Mac: contemplados en el código, sin probar
Si algo falla allí, mira en este orden:
1. **Que encuentre los programas.** El error dice cuál falta. Se arregla con `CHROME`, `FFMPEG` y `FFPROBE` (rutas completas).
2. **Las pruebas:** `node kit/estudio/pruebas/exporta.mjs`. Dicen qué parte falla: colores, cuadros, reparto o limpieza.
3. **La gráfica.** Repite con `EXPORTA_CPU=1`. Si así funciona, es la tarjeta o su controlador; pasa sobre todo en servidores Linux sin pantalla.
4. **Chrome no abre en Linux.** Puede ser un Chromium de snap, que no llega a la carpeta temporal, o que falten bibliotecas del sistema. Instala Google Chrome y apúntalo con `CHROME`.
5. **Abre muy pocos videos a la vez en Mac.** La memoria se lee con `vm_stat`: compárala con el Monitor de Actividad. Mientras tanto, usa `simultaneos`.
6. **Dónde se queda:** `EXPORTA_DETALLE=1` anota cada paso.

Pruebas: `node kit/estudio/pruebas/exporta.mjs` (20 pruebas, de 2 a 4 minutos).
