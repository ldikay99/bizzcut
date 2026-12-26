# Flujo completo: de las tomas en crudo al reel terminado

> **Antes de esto van los tres pasos** (`CLAUDE.md`, «Tres pasos, en este orden»): storyboard, variantes que elige la persona y video. Este documento es la parte de **video con persona**, y sirve también para los tramos grabados de una pieza mixta. Una pieza 100 % generada se construye con `docs/06-piezas-html.md` y la ficha de su estilo.
>
> **¿Todavía no hay tomas?** No se espera a nadie: se arma la plantilla con el avatar reemplazable que describe esa sección. Cuando llegue la grabación, entra por el paso 0.

Los comandos se corren desde la raíz del repo. Los de Python, con el entorno activado (`source .venv/bin/activate`).

```
material ──► 0. inventario ──► 1. corte ──► 2. transcripción ──► 3. guion visual
                                                                      │
                                         ┌────────────────────────────┤
                                         ▼                            ▼
                               4. capa de subtítulos       5. escenas de gráficos
                                         └─────────────┬──────────────┘
                                                       ▼
                                   6. armado ──► 7. revisión ──► final.mp4
```

> **Regla de oro:** solo se trabaja con **tomas en crudo**, sin subtítulos ni gráficos quemados. Un video ya editado trae sus propios textos: los nuestros quedarían encima, duplicados. Y no se tapan ni se borran textos quemados con desenfoques o rellenos, porque siempre se nota.

---

## 0. Inventario del material (cuando hay muchas tomas)

Al principio, con muchas tomas, nada tiene sentido: hay repeticiones, arranques falsos, pausas y pruebas. Por eso, antes de pensar en el reel, **se inventaría todo**:

```bash
python kit/herramientas/inventario.py material/2026-12-sesion-clinica
```

Este paso:
- transcribe cada toma **una sola vez**, con `large-v3-turbo`, que tarda más o menos lo que dura el material;
- guarda el resultado en caché: si llegan más tomas, se corre igual y solo transcribe las nuevas;
- deja todo en `material/2026-12-sesion-clinica/_inventario/`.

Qué deja:
- **`inventario.md`:** una tabla por toma (duración, formato, % de voz, cómo empieza) y todas sus frases con id y tiempos. Las marcas:
  - `★G3`: la mejor versión de una frase repetida, la última completa;
  - `⟲G3`: otra versión de la misma frase;
  - `✂`: arranque falso;
  - `··4.2s`: pausa larga.
- **`tomas.jpg`:** una miniatura por toma, para ver qué es cámara, pantalla o B-roll.
- **`frases.json`:** lo que usa `armar.py`.

Con el inventario se arma el **mapa del material**:
- qué temas o videos hay;
- qué frases dicen cada cosa;
- cuál versión usar de cada frase repetida;
- qué tomas son B-roll.

Ese mapa se le muestra a la persona que pidió el video antes de cortar: así se acuerda qué reel sale de qué parte.

## 0b. Crear el reel

```bash
./nuevo_reel.sh clinica-sonrisa
```

Si no se hizo inventario (pocas tomas), las tomas se copian a `proyectos/clinica-sonrisa/tomas/`, tal cual salen del celular.

## 1. Corte (las frases en orden, sin silencios ni repeticiones)

Hay tres caminos. Todos terminan en `salida/corte.mp4`.

**A. Por frases del inventario (el camino normal con muchas tomas).** En `montaje.json`:

```json
"inventario": "../../material/2026-12-sesion-clinica/_inventario/frases.json",
"tomas": [
  {"frases": ["IMG_0412#2"]},
  {"frases": "IMG_0415#1-IMG_0415#4", "zoom": 1.15},
  {"frases": ["IMG_0420#3", "IMG_0420#5"], "entrada": "destello"}
]
```

- Cada bloque reúne frases de **una misma toma**. Se pueden saltar frases: `#3, #5` deja fuera la `#4`.
- Los bordes se ajustan a la **voz real**, por la energía del audio: no se comen finales de palabra (ni las "s") y no queda aire muerto.
- Las pausas internas de más de 0,40 s se quitan. Entre frases queda un respiro natural de unos 0,2 s.
- Si hace falta ajustar, van en la raíz del `montaje.json` o en cada bloque: `"pausa_max"`, `"aire_antes"` (0,06) y `"aire_despues"` (0,14).

**Cómo leer el material (lo que se aprendió con el primer cliente):**
- **Tomas a cámara:** quien presenta habla mirando a la cámara. Su imagen y su voz van juntas.
- **Tomas de voz en off:** la cámara apunta a la pared o al techo, pero la voz es buena. Se reconocen en `tomas.jpg` (no aparece nadie) y por el % de voz alto. Su imagen **nunca** se ve: se cubre entera con B-roll o con un gráfico (`"cubrir"`).
- **B-roll** (pantallas, celular, manos): su audio **nunca** se usa, porque suele traer comentarios de quien graba. Ojo: el inventario transcribe esos comentarios como si fueran frases.
- **Huecos:** si una voz en off habla de algo que no se grabó (por ejemplo, el CRM), se cubre con una escena de gráficos del estilo, o se pide la captura de pantalla.

**Los silencios no siempre sobran.** El inventario marca cada silencio:
- `▲` **con movimiento:** muestra algo, escribe, señala, se gira hacia la pantalla después de "ven y te muestro". Se mira la foto en `_inventario/silencios/` antes de decidir.
- `·` **quieto:** aire muerto. Se corta.

Para conservar un movimiento se usa `"extender": [0, 0.9]`, que deja 0,9 s después de la última frase (el giro). Para conservar un tramo entero con sus pausas se usa `"mantener_pausas": true`.

**Cortes y transiciones** (la regla que más se nota):
- **Corte seco** siempre, por defecto.
- **Salto dentro del mismo plano** (se quitó una pausa): `armar.py` alterna solo el encuadre, con un punch-in de 1,12×. Es un corte, no un efecto.
- **Dos tomas seguidas con el mismo encuadre:** `"zoom": 1.12` en la segunda.
- **A cámara ↔ B-roll:** corte seco. El giro de quien presenta hacia la pantalla ya es la transición: se corta sobre el movimiento.
- **Destello:** como máximo 1 o 2 en todo el reel, al entrar a un acto nuevo. Nunca en cada corte.

**B-roll pegado al bloque.** Con `"cubrir"`, el B-roll se mueve con su frase si se cambia el orden:

```json
{"frases": "A010#1-A010#2",
 "cubrir": [{"video": "../../material/cliente/tomas/IMG_4006.MOV", "desde": 9.0, "dur": 2.8},
            {"video": "../../material/cliente/tomas/IMG_4007.MOV", "desde": 69.5}]}
```

El último tramo llena hasta el final del bloque. Para que cada imagen caiga sobre su palabra, se usan los tiempos por palabra de `frases.json`. Por ejemplo, la foto amoblada aparece justo cuando dice "editar fotografías".

**B. Con reel-studio.** Funciona bien cuando hay una o pocas tomas largas: tiene `find_retakes`, `cut_silences`, punch-ins, transiciones, recorte de persona, música y máster. Se exporta **sin subtítulos** y en `montaje.json` queda como una sola toma:

```json
"tomas": [{"archivo": "tomas/corte_reel_studio.mp4", "desde": 0, "hasta": 58.4}]
```

Ver [05-motor.md](05-motor.md).

**C. A mano, por segundos.** Por ejemplo `{"archivo": "tomas/A001.mov", "desde": 1.20, "hasta": 5.90}`, con `zoom` y `"entrada": "destello"` igual que arriba.

Después, en cualquiera de los tres caminos:

```bash
python kit/herramientas/armar.py proyectos/clinica-sonrisa/montaje.json --solo-corte
```

Este paso deja:
- `salida/corte.mp4`;
- `salida/corte_mapa.txt`, que dice qué frase cae en qué segundo del reel;
- la **duración exacta**, que imprime en pantalla.

## 2. Transcripción con tiempos por palabra

```bash
python kit/herramientas/transcribir.py proyectos/clinica-sonrisa/salida/corte.mp4 proyectos/clinica-sonrisa
```

Deja tres archivos:
- `palabras.json`: cada palabra con su segundo;
- `transcripcion.txt`: frases con tiempos;
- `bloques_borrador.js`: los subtítulos ya agrupados.

Si el corte salió por frases (camino A), al final **compara lo que se oye con las frases elegidas**:
- `✓ El corte dice exactamente las frases elegidas`: el corte está bien;
- `⚠ … se esperaba «las citas» y se oye «la cita»`: en ese segundo se comió o se coló algo. Se revisa y se ajusta `aire_despues`, `aire_antes` o los ids. Algunas diferencias son solo errores de transcripción.

Corrige lo que Whisper entienda mal, sobre todo nombres y términos, **antes** de hacer los subtítulos. Cómo, y qué agregar según lo que pida la persona: [voz.md](voz.md), sección 2.

**Siempre se transcribe el corte, no las tomas.** Los tiempos de los subtítulos son los del reel final.

## 3. Guion visual: qué se ve en cada tramo

Es el **storyboard** de un reel con persona. Antes de dibujar nada, se escribe una tabla con lo que se ve en cada tramo, mirando la transcripción. Se enseña con una foto por escena; aprobada, se sacan de 2 a 4 variantes de las escenas clave y elige la persona. Solo entonces se sigue con el paso 4. Ejemplo (el de Fede):

| Tramo | Qué se dice | Qué se ve |
|---|---|---|
| 0–4,8 | gancho | cámara + subtítulos + insignias (🦷, Colombia) |
| 4,8–24 | el problema | cámara y B-roll + subtítulos |
| 24–37,1 | "todo en un solo lugar… agente omnicanal" | **escena:** bandeja + agente |
| 43,4–54 | "un agente de voz lo llamará" | **escena:** llamada con transcripción en vivo |
| 67,2–76 | "deja de perder pacientes… de principio a fin" | **escena:** sin vs. con agente + recorrido |

- **Escena de gráficos:** cuando se explica **cómo funciona** algo, se **muestra el caso concreto**, con nombres, mensajes y horas reales del cliente. Nunca íconos genéricos ni datos inventados: si faltan, se le preguntan a la persona que pidió el video.
- **Cámara:** cuando habla una persona y su cara importa.
- **B-roll:** cuando se nombra algo que se puede filmar (el celular, el dashboard).

## 4. Capa de subtítulos

`proyectos/<reel>/capa_subs.html`:
1. pon `data-duration` con la duración del paso 1;
2. pega los BLOQUES de `bloques_borrador.js` y corrígelos (ver [02-subtitulos.md](02-subtitulos.md));
3. **saca los bloques de los tramos con escena de gráficos**: las escenas traen sus propios subtítulos, en la franja de arriba.

Revisa con fotos antes de renderizar todo, porque el render completo tarda:

```bash
node kit/herramientas/render.js proyectos/clinica-sonrisa capa_subs.html - --fotos 1,3.2,8 --carpeta proyectos/clinica-sonrisa/salida/fotos
```

Cuando esté bien, el render completo con alfa (unos 7 minutos por minuto de reel):

```bash
node kit/herramientas/render.js proyectos/clinica-sonrisa capa_subs.html proyectos/clinica-sonrisa/salida/capa_subs.mov --alfa
```

## 5. Escenas de gráficos

Cada escena es un HTML en `proyectos/<reel>/escena_<nombre>.html`. Se parte de:
- `escena_plantilla.html`;
- o de una escena de `proyectos/fede/`, si el caso se parece: bandeja, llamada o recorrido.

Ver [03-escenas.md](03-escenas.md).

```bash
node kit/herramientas/render.js proyectos/clinica-sonrisa escena_bandeja.html - --fotos 1,4,7,10 --carpeta proyectos/clinica-sonrisa/salida/fotos
node kit/herramientas/render.js proyectos/clinica-sonrisa escena_bandeja.html proyectos/clinica-sonrisa/salida/escena_bandeja.mp4
```

## 6. Armado

En `montaje.json` se agrega lo que va **encima** de la imagen. La voz sigue debajo.

```json
"encima": [
  {"video": "tomas/broll_celular.mov", "inicio": 16.0, "desde": 2.0, "dur": 8.0},
  {"video": "salida/escena_bandeja.mp4", "inicio": 24.0}
],
"destellos": [54.0],
"capa": "salida/capa_subs.mov",
"musica": {"archivo": "tomas/musica.mp3", "db": -24}
```

- `inicio`: segundo **del reel** donde empieza.
- `desde` y `dur`: qué parte del clip se usa.
- La música es opcional: se baja sola cuando hay voz.

```bash
python kit/herramientas/armar.py proyectos/clinica-sonrisa/montaje.json --rapido   # para revisar
python kit/herramientas/armar.py proyectos/clinica-sonrisa/montaje.json            # final
```

El resultado queda en `salida/final.mp4`:
- H.264 1080×1920 a 30 fps;
- audio a −14 LUFS, sin pasar de −1,5 dBTP.

## 7. Revisión

Primero la lista de sí o no de [criterio.md](criterio.md); después, [04-revision.md](04-revision.md). En corto:

```bash
python kit/herramientas/revisar.py proyectos/clinica-sonrisa/salida/final.mp4                 # hoja cada 2 s
python kit/herramientas/revisar.py proyectos/clinica-sonrisa/salida/final.mp4 --uniones 24,37.1  # cada corte, cuadro por cuadro
```

Se corrige y se vuelve a armar. Para terminar, conviene pasar el reel por [juez-reels](https://github.com/Bizzgrowth/juez-reels) antes de publicarlo.
