# Inventario de derechos · qué va y qué no va en la edición para clientes

Fecha: 2026-12-15. Hecho recorriendo el repo de origen (`bizzcut`, rama `local/estaciones`) y comprobado con `bizzcut-estudio/fabrica/verificar.sh` sobre el paquete armado. No es asesoría legal: lo marcado **ABOGADO** conviene confirmarlo antes de cobrar.

**Regla aplicada:** entra solo lo que es propio, o de terceros con licencia que permite redistribuirlo dentro de un producto de pago. Ante la duda, queda fuera y se anota.

## 1. Personas

| Qué | Dónde está en el origen | Decisión | Por qué |
|---|---|---|---|
| Tomas y piezas con Dayanne | `proyectos/` (reels, promos, tutoriales), `docs/presentacion/` (paneles), `docs/img/` | **FUERA** | Imagen y voz de una persona real. Venderlas exige su autorización escrita para ese uso |
| Voz clonada o generada | `kit/herramientas/voz.py`, `voz_real/`, recetas con ElevenLabs | **FUERA** | Voz de una persona real y servicio de pago de terceros |
| Nombres de personas del equipo, usuario del computador, correos | Comentarios, rutas, memoria, `instalar.sh` | **FUERA** | El verificador falla si aparece cualquiera (`fabrica/prohibido.txt`) |
| Personas en ejemplos de los estilos nuevos («Julián P.», «Samuel C.» en la agenda de `interfaz-ampliada`) | `kit/estilos/interfaz-ampliada/` | **DENTRO** | Nombres de pila inventados con inicial, en un negocio ficticio |

## 2. Marcas propias y de clientes

| Qué | Decisión | Por qué |
|---|---|---|
| Marca BizzCut (nombre y logo) | **DENTRO** | Es el producto. **Decisión del dueño:** registrar la marca antes de invertir en pauta |
| Marca BizzGrowth, BizzSound, Open Bot, BidFlow y demás productos de la agencia | **FUERA** | Material de la agencia, no del producto. El verificador los bloquea por nombre |
| Clientes reales o con aspecto de reales (casos, reels de cliente, tutoriales de productos) | **FUERA** (todo `proyectos/`) | Datos y marcas de terceros |
| Negocios de los ejemplos de la edición (Café Aurora, Pétalo, La Pulpa, Ritmo Gym, Masa Madre, Taller Norte, Huellitas, Clínica Brisa; Barro Lento, La Huerta de Lola, Verde Vivo, La Espiga, Café Cometa, Turnito, Barbería Don Filo, Envíos Colibrí) | **DENTRO**, con aviso | Son inventados. **Pendiente del dueño:** una búsqueda rápida de cada nombre en su país; si alguno coincide con un negocio real conocido, se cambia en `fabrica/capa/ejemplos/marcas.js` o en el estilo y se vuelve a armar |

## 3. Personajes y marcas ajenas

| Qué | Decisión | Por qué |
|---|---|---|
| Clawd (personaje de Anthropic) | **FUERA** | Propiedad de Anthropic. Estaba en `challenge/kit` |
| Píldora «Funciona con Claude» y logos de Claude en piezas | **FUERA** (`kit/estilos/objeto-3d/ejemplos/`) | Sugiere respaldo oficial |
| Menciones a Claude, Claude Code, Codex, Gemini, Cursor, Instagram, TikTok, WhatsApp | **DENTRO**, solo como texto | Uso nominativo: se nombran para decir con qué funciona. Sin logos. Aviso de no afiliación en `LICENCIA.md` y `LICENCIAS-TERCEROS.md`. **ABOGADO:** confirmar el texto del aviso |
| Notas a mano «Claude, corta silencios…» en las muestras de `objeto-3d/estaciones` | **DENTRO** como muestra interna; no se usan en paneles ni en la página de venta | Mencionan edición de reels, que esta edición no promete |
| Réplicas de interfaces ajenas (macOS, Safari, Finder, VS Code, GitHub, WhatsApp, terminal de Claude Code) | **FUERA** (todo `challenge/kit/componentes`) | Diseños e íconos de terceros. Las skills que dependen de ellas (`video-producto`, `tutorial-producto`, `clase-con-apoyos`) quedan fuera |
| Interfaz del ejemplo de `interfaz-ampliada` («Turnito») | **DENTRO** | Interfaz inventada, sin íconos ni marcas de terceros |

## 4. Código de terceros

| Qué | Licencia | Decisión |
|---|---|---|
| puppeteer-core | Apache 2.0 | **DENTRO como dependencia:** lo descarga `npm` al instalar; no va en el paquete |
| Chrome / Chrome for Testing | Condiciones de Google | No va en el paquete: se usa el del equipo o lo descarga el instalador desde Google |
| FFmpeg (del equipo, o `ffmpeg-static` y `ffprobe-static`) | LGPL/GPL | No va en el paquete: lo descarga el instalador. Por eso no nos alcanza la obligación de entregar su código |
| Pillow, NumPy, SciPy, SoundFile, pyloudnorm | MIT, BSD | No van en el paquete: los instala `pip` |
| **GSAP 3.14.2**, del que dependen los siete estilos gráficos | Licencia estándar de GSAP (gratuita, de Webflow). No es código abierto | **NO VA EN EL PAQUETE:** lo descarga el instalador desde npm al equipo del comprador. **Queda una duda para el dueño.** Ver abajo |
| Programas de `laboratorio/` (código de terceros copiado, modelos, BidFlow) | Varias, sin revisar | **FUERA** |
| Blender y `bpy` (estilo `objeto-render`) | GPL | **FUERA:** pesa 900 MB, el estilo no está aprobado y su script apunta a un servidor interno |
| faster-whisper, transcripción, armado de reels | MIT y otras | **FUERA:** son para reels con personas |

**GSAP, la única licencia que merece una decisión.** Leída el 2026-12-15 en https://gsap.com/community/standard-license/. El agente que creó los estilos gráficos llegó por su cuenta a la misma lectura (su nota está en el origen, `kit/estilos/comun/LICENCIAS.md`). Dos dudas:

1. **Redistribución.** La licencia concede usar, reproducir e implementar GSAP, también en proyectos comerciales y sin costo, pero no nombra de forma expresa la redistribución del archivo dentro de un producto que se vende. **Resuelto sin depender de la respuesta:** el paquete ya no trae `gsap.min.js`; `instalar.sh` lo baja de npm (su fuente oficial) al equipo de quien compra, y `verificar.sh` falla si el archivo aparece dentro de un paquete. Probado: instalación en limpio, GSAP 3.14.2 descargado y un estilo gráfico renderizado.
2. **Uso prohibido.** La licencia prohíbe usar GSAP en «tools that allow users to build visual animations without code» que compitan con las funciones de animación visual de Webflow. Sus preguntas frecuentes dicen que el código generado por IA con GSAP no es un uso prohibido y que animan a construir herramientas sobre GSAP que no compitan directamente con Webflow. BizzCut no es un constructor visual: es código que una IA escribe y un renderizador convierte en video. Mi lectura es que está permitido, pero **decidirlo le toca a quien concede la licencia.** Opciones para el dueño:
   - Escribir a GSAP/Webflow (ofrecen revisar casos dudosos) y guardar la respuesta. **Recomendada antes de pautar.**
   - Vender sin los siete estilos gráficos mientras llega la respuesta: quitar una línea en `fabrica/incluir.rsync` y volver a armar. Quedan `cartel` y `objeto-3d`, que no usan GSAP.
   - Cambiar el motor de esos estilos por la Web Animations API o una línea de tiempo propia: solo usan `timeline`, `to`, `fromTo`, `set` y curvas. Es trabajo de programación, no hecho.

## 5. Tipografías

Todas las que van en el paquete son de Google Fonts. Avisos de autoría leídos de los propios archivos y listados en `LICENCIAS-TERCEROS.md`.

| Qué | Licencia | Decisión |
|---|---|---|
| Inter, Plus Jakarta Sans, JetBrains Mono, Titan One, Shrikhand, Kaushan Script, Gochi Hand, Caveat Brush, Knewave, Chango, Bowlby One, Reenie Beanie (`kit/estilos/objeto-3d/fuentes/`) | SIL OFL 1.1 | **DENTRO.** La OFL permite incluirlas en un producto de pago; prohíbe venderlas solas. Se incluye el texto de la licencia. **Por confirmar** en fonts.google.com que Knewave y Reenie Beanie figuran hoy como OFL: sus archivos no traen el campo de licencia, solo el de autoría |
| Archivo, Bricolage Grotesque, Caveat, Source Serif 4, IBM Plex, Alfa Slab One, Barlow Condensed, Instrument Serif, Outfit (estilos gráficos) | SIL OFL 1.1 | **DENTRO** (lista en `kit/estilos/comun/LICENCIAS.md`, hecha por el agente que los creó) |
| Permanent Marker (`cuaderno-marcador`) | Apache 2.0 | **DENTRO** |
| Tipografías del sistema o de macOS (SF Pro y similares) | Apple | **FUERA:** estaban en las réplicas de interfaces |

## 6. Sonidos y música

| Qué | Decisión | Por qué |
|---|---|---|
| Librerías comerciales del disco de sonidos y sus derivados (incluido `challenge/kit/sonido/banco`) | **FUERA, sin excepción** | Su licencia prohíbe redistribuir. El verificador bloquea cualquier mención y `armar.sh` aparta los archivos que las nombren |
| Videos con ese audio (`proyectos/ig-idea/versiones/v1_aprobada/`, `proyectos/estaciones-bizzcut/salida/invierno.mp4`) | **FUERA** de la edición y de la página de venta | Llevan sonidos de esas librerías |
| Banco propio `kit/sonidos/` (síntesis propia y grabaciones CC0, con `CREDITOS.json`) | **DENTRO, solo en la edición con sonidos** | Se copia el banco terminado, sin `fuentes/` ni `scripts/`. `empaquetar.sh` exige `LISTO_V1.txt` y `LICENCIA.md` |
| Música original `kit/sonidos/musica/` | **DENTRO si existe al armar** | El comprador puede usarla en sus videos y en los de sus clientes; no puede revenderla suelta ni registrarla como suya (apartado 4 de la licencia). La página y la ficha la mencionan solo con la cantidad real que cuente `empaquetar.sh` |

## 7. Lo que queda fuera por decisión de producto

| Qué | Decisión | Nota |
|---|---|---|
| **Recetas y skills de reel-studio** (`reel-promo`, `reel-caso-cliente`, `docs/05-reel-studio.md`, estilo `caso-cliente`) | **FUERA · DECISIÓN PENDIENTE DEL DUEÑO** | Dependen de otro repo privado, de tomas con personas y de un reel de referencia medido. Si se quieren vender, es otro producto u otra edición: hay que resolver de quién es reel-studio, sus dependencias y probarlo como comprador. La edición actual dice claro que no edita videos con personas |
| Curso AI Challenge (`challenge/`) | **FUERA** | Es otro producto. Trae a Clawd y las réplicas de interfaces |
| `laboratorio/` | **FUERA** | Experimentos y código de terceros |
| Estilo `objeto-render` | **FUERA** | No aprobado, depende de Blender y de un servidor interno |
| `docs/ideas/bizzcut.md` | **FUERA** | Son ideas para vender BizzCut, no para el comprador |
| Todo `proyectos/`, historial de git, memoria, `.env`, rutas del computador | **FUERA** | El paquete se arma copiando archivo por archivo a una carpeta nueva, sin `.git` |

## 8. Lo que es propio y va

Motor `objeto-3d` (taller de materiales), estilo `cartel` (nuevo, hecho para esta edición), los siete estilos gráficos, `render.js`, `revisar.py`, `sonido.py`, las skills y los agentes reescritos para el comprador, los documentos, los ejemplos, las muestras y los paneles (todos renderizados con el propio producto, sin personas).

## 9. Cómo se comprueba

`bizzcut-estudio/fabrica/verificar.sh <carpeta>` falla si encuentra: rutas absolutas de un computador, nombres de personas del equipo, marcas de la agencia, Clawd, el curso, otros repos, clientes, librerías de sonido prohibidas, servicios de pago, claves, correos, restos internos, estilos o skills excluidos, `.git`, `.env`, enlaces simbólicos, audio o video fuera de `muestras/` y `kit/sonidos/`, o un banco de sonidos sin licencia. Corre solo en cada armado y otra vez sobre cada `.zip` ya descomprimido.

## 10. Decisiones que son del dueño

1. **reel-studio:** ¿se vende alguna vez? (Hoy fuera.)
2. **GSAP:** ya no se redistribuye (lo baja el instalador). Falta decidir si se escribe a GSAP por la cláusula de herramientas sin código, o si se vende sin los estilos gráficos mientras tanto.
3. **Licencia de uso:** revisión de un abogado y los campos entre corchetes (titular, soporte, actualizaciones, ley aplicable, individual o equipo).
4. **Nombres de los negocios de ejemplo:** búsqueda rápida en su mercado.
5. **Marca BizzCut:** registro.
6. **Autorización de Dayanne** si en el futuro se quiere usar su imagen en la venta. Hoy no aparece en nada de lo que se entrega.
