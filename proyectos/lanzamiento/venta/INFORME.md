# Informe · BizzCut como producto

Fecha: 2026-12-15. Carpetas de trabajo: `/home/dikay/Documentos/bizzcut-estudio/` (edición para clientes, con git local y sin remoto) y `/home/dikay/Documentos/bizzcut/proyectos/lanzamiento/venta/` (material de venta). El repo de origen no se modificó fuera de esta carpeta.

## 1. Qué hay

### La edición para clientes
- **Paquetes** (fuera de git): `/home/dikay/Documentos/bizzcut-estudio/paquetes/bizzcut-1.0.0.zip` (19 MB) y `/home/dikay/Documentos/bizzcut-estudio/paquetes/bizzcut-1.0.0-con-sonidos.zip` (72 MB, 534 efectos). Los dos salen del mismo origen; el segundo es el primero más `kit/sonidos/`. La música (8 piezas, 5 versiones cada una) va en `bizzcut-1.0.0-musica.zip`, que se descomprime encima de la edición con sonidos. `fabrica/musica.sh` la pasa de WAV de 24 bits (543 MB) a FLAC de 16 bits con dither: **179 MB** medidos en la prueba. Comprobado con el Python del comprador: mismo número de muestras en los 40 archivos, diferencia máxima con el WAV de 0,00006 (−84,5 dBFS, dos pasos de 16 bits), y en los 8 bucles el salto entre la última muestra y la primera es el mismo que en el WAV y queda muy por debajo del salto normal entre muestras; `sonido.py` mezcló una partitura con música FLAC sin cambios. **Armado final hecho** tras el cierre del banco (`kit/sonidos/CERRADO.txt`):

| Zip | Peso | sha256 |
|---|---|---|
| `bizzcut-1.0.0.zip` | 19 MB (19 324 171 bytes) | `9b284b412686eb70a0d3ca8d666603ee205536f246d843ce8f14c15fbc2623ff` |
| `bizzcut-1.0.0-con-sonidos.zip` | 72 MB (74 984 498 bytes) | `4164b85622fd15b840b79f25b6c463cade9f709c931068c3f7afcfc2c8746f2c` |
| `bizzcut-1.0.0-musica.zip` | 169 MB (177 038 428 bytes) | `b9c200b64398941aa898c9e3ef8e5c4bcebd599d93595733f7b95b2f37f76e74` |

Prueba final como comprador (carpeta nueva, HOME temporal, sin sudo, Linux): con-sonidos + música descomprimidos, `./instalar.sh` completo en **103 s**, diagnóstico todo en verde (534 efectos y 8 piezas de música); proyecto nuevo e imagen 1080×1920 en **2 s** (mirada); video de 6 s por la cola con `--cpu --workers 1` en **144 s** (H.264 High 4.0, yuv420p, BT.709, 180 fotogramas; fotogramas mirados); el mismo video con 8 efectos del banco (0 ms de desfase, −23,9 LUFS, pico −2,2 dBTP) y con música FLAC debajo (−24,3 LUFS, pico −2,5 dBTP). Después de esa prueba solo cambió `muestras/cafeteria_con_sonido.mp4` (rehecha con los whooshes nuevos); el resto de los zips es idéntico a lo instalado.

**La licencia del banco (`kit/sonidos/LICENCIA.md`) y la del producto (`LICENCIA.md`) son borradores hasta que el dueño las apruebe.** En el paquete van sin el aviso de borrador. El anexo provisional ya no se incluye (la licencia del banco ya prohíbe revender y registrar como propio); quedó en `/tmp/bizzcut-papelera/estudio-anexo/ANEXO.md`.
- **Producto armado:** `/home/dikay/Documentos/bizzcut-estudio/producto/`. No se edita a mano: se regenera.
- **Fábrica:** `/home/dikay/Documentos/bizzcut-estudio/fabrica/` (`armar.sh`, `verificar.sh`, `empaquetar.sh`, `muestras.sh`, `incluir.rsync`, `limpieza.sed`, `prohibido.txt`, `capa/`). Cómo se usa: `fabrica/LEEME.md`. Para recoger lo que añadan los demás: `fabrica/armar.sh --paquetes`.

Qué trae el producto:
- **Instalador sin contraseña** (`instalar.sh` → `bizzcut.mjs instalar`): renderizador, Chrome y ffmpeg propios si el equipo no los tiene, Python opcional, y una imagen de prueba al final.
- **Diagnóstico** (`node bizzcut.mjs diagnostico`): dice qué falta y cómo arreglarlo.
- **Un solo comando para todo:** `nuevo`, `imagen`, `fotos`, `video`, `sonido`, `unir`, `revisar`, `python`.
- **Estilo `cartel`, hecho para esta edición:** la pieza se describe en un archivo corto (`pedido.js`) y sale en tres tamaños y en video de 6 s, con la marca de `marca/marca.js`. 11 materiales, 6 ambientes, 25 íconos en relieve.
- **`EMPIEZA_AQUI.md`:** qué se necesita (incluida la IA, que se paga aparte), tres pasos, primer pedido para copiar y 15 pedidos por tipo de negocio, sección para Windows.
- **Skill `configurar-marca`** (una vez; la usan todas las piezas) y `docs/problemas.md` con los tropiezos más probables.
- **README como página de producto,** con 7 paneles nuevos hechos con el propio producto, sin personas ni marcas ajenas.
- Lo que hicieron los otros agentes y pasó la verificación: 7 estilos gráficos, 9 skills, 2 agentes y 52 ideas por negocio (de 72: se quitaron las que piden reels con personas y las de vender BizzCut).
- **Total:** 9 estilos, 16 skills, 8 agentes.

### Para vender (`/home/dikay/Documentos/bizzcut/proyectos/lanzamiento/venta/`)
| Archivo | Qué es |
|---|---|
| `DERECHOS.md` | Inventario de derechos y tabla de decisiones |
| `pagina-de-venta.html` | Página de un solo archivo, responsive, con piezas reales y el precio por completar. La genera `construir_pagina.py` |
| `FICHA_WHOP_GUMROAD.md` | Texto de la ficha, mensaje de entrega y qué subir |
| `LICENCIA.md` | Licencia de uso comercial (la misma que va en el paquete). Borrador para abogado |
| `MENSAJES.md` | Comentario, precio, dudas, compra, seguimiento, testimonio, reembolso |
| `FAQ.md` | Preguntas honestas con tiempos y requisitos medidos |
| `REEMBOLSO.md` | Política propuesta, con notas para decidir |
| `PLAN_14_DIAS.md` | Plan de lanzamiento |

## 2. Qué comprobé y cómo

**Limpieza.** `fabrica/verificar.sh` sobre `producto/` y sobre cada `.zip` descomprimido en una carpeta nueva: **LIMPIA** en los dos. Busca rutas absolutas, nombres de personas, marcas de la agencia, Clawd, el curso, otros repos, clientes, librerías de sonido prohibidas, servicios de pago, claves, correos, restos internos, estilos excluidos, `.git`, `.env`, enlaces simbólicos, audio o video fuera de lugar y banco sin licencia.

**Como comprador** (zip descomprimido en carpeta nueva, `HOME` temporal, sin sudo, siguiendo solo `EMPIEZA_AQUI.md`), en este equipo con Linux y con los demás agentes trabajando a la vez:

| Prueba | Resultado |
|---|---|
| A · con el Chrome y el ffmpeg del equipo | Instalación en **85 s**. Diagnóstico: todo listo |
| B · sin Chrome ni ffmpeg (los descarga) | Instalación en **205 s**. Chrome 159 y ffmpeg propios funcionando. 1,3 GB en disco |
| C · edición con sonidos | Instalación en **63 s**. Diagnóstico: banco reconocido (531 efectos en ese momento; 534 en el paquete final). Mezcla de la plantilla: 8 sonidos con 0 ms de desfase, −23,3 LUFS, pico −2,2 dBTP |
| Marca con logo SVG + proyecto nuevo + imagen 1080×1920 | **4 s** de cálculo. Revisada a tamaño real |
| Paquete final (después de los últimos cambios), instalación en limpio | **49 s**, todo listo; imagen de un proyecto nuevo en 4 s |
| Estilos gráficos desde el paquete (`editorial-suizo`, `isometrico`, `semitono-retro`) | Sacan foto con `bizzcut.mjs fotos`. En el paquete final, con GSAP descargado por el instalador (instalación en **49 s**) |
| Herramientas de Python (`colores.py`, `sonido`) | Funcionan con el entorno que crea el instalador |
| Video de 6 s desde el paquete B | **150 s** de cálculo (180 fotogramas), con el Chrome y el ffmpeg descargados por el instalador, dibujando con el procesador. Esperó 31 min en la cola compartida. Un segundo render con el formato final (el que va en `muestras/cafeteria.mp4`) tardó **164 s**. Verificado por el renderizador (H.264 High 4.0, yuv420p, BT.709, 180 fotogramas) y revisado por fotogramas con `bizzcut.mjs revisar` |

**Calidad visual.** Miré a tamaño real las 16 muestras, los 7 paneles y la página de venta en 1280 px y en 390 px (sin desborde horizontal). Corregí: íconos sobre el texto, ambiente encima de las palabras y de la llamada, paneles con títulos pisados. Al final rehice el formato historia para que marca, palabras, nota, objeto y llamada quepan en la zona útil de Reels (x 140–940, y 270–1440), que es la tabla que el repo adoptó durante la noche; se volvieron a sacar todas las muestras y los paneles.

**Lo que no pude comprobar:**
- **macOS y Windows con WSL:** no hay equipos. El instalador los contempla y la guía trae sus pasos, pero no están probados. La página, la ficha y las FAQ lo dicen.
- **El sonido:** no puedo oír. Doy medidas (sincronía, LUFS, pico); alguien debe escuchar la mezcla de `plantillas/cartel/sonido.json`.
- **Una IA siguiendo las skills de principio a fin:** las probé ejecutando yo cada paso, no con otra IA leyendo `AGENTS.md`.

## 3. Qué falta
- **Escuchar el sonido y la música.** El banco llegó completo durante la noche: 534 efectos, 8 piezas de música y su licencia. Nadie los ha oído (ni quien los hizo ni yo). Antes de vender la edición con sonidos hay que escuchar `muestras/cafeteria_con_sonido.mp4` (mezcla de la plantilla: 8 efectos con 0 ms de desfase, −23,8 LUFS, pico −2,2 dBTP) y las 8 piezas. Si la música no convence, basta con no subir `bizzcut-1.0.0-musica.zip` y quitar la frase de la página (poner `musica=0` en `paquetes/CONTENIDO_SONIDOS.txt` y correr `construir_pagina.py`).
- **Licencias en borrador:** la del producto y la del banco de sonidos esperan la aprobación del dueño y la lectura de un abogado.
- Prueba real en Mac y en WSL (día 2 y 3 del plan).

## 4. Qué debe decidir el dueño
1. **Precio** (la página, la ficha y los mensajes tienen el espacio).
2. **reel-studio:** quedó fuera, con sus skills (`reel-promo`, `reel-caso-cliente`) y el estilo `caso-cliente`. ¿Se vende alguna vez, como otra edición?
3. **GSAP:** los 7 estilos gráficos dependen de él. Ya no va en el paquete (su licencia no autoriza de forma expresa redistribuirlo): lo descarga el instalador, probado. Queda la cláusula que prohíbe «herramientas para animar sin código» que compitan con Webflow: recomiendo escribirles antes de pautar. Detalle y alternativas en `DERECHOS.md`.
4. **Abogado:** `LICENCIA.md` y `REEMBOLSO.md`, y completar los corchetes (titular, soporte, actualizaciones, ley, licencia individual o de equipo).
5. **Reembolso:** propuse 14 días sin condiciones duras; hay alternativa más conservadora en el mismo archivo.
6. **Nombres de los negocios de ejemplo:** revisar que ninguno coincida con un negocio conocido de su mercado.
7. **Una edición o dos:** si se vende la de sonidos aparte o como única.
8. **Canal de soporte y política de actualizaciones.**

## 5. Notas
- No hice commit ni cambios en el repo de origen fuera de `proyectos/lanzamiento/venta/`. En `bizzcut-estudio` hay commits locales, sin remoto.
- Nada se borró: lo reemplazado está en la papelera temporal del sistema (`bizzcut-papelera`).
- No se usaron servicios de pago, conectores ni artifacts. Se consultó la licencia de GSAP en su página.
- Los videos con audio de librerías comerciales no se usaron en ningún lado.
