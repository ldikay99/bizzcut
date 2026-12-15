# Bizzcut

**El kit de edición de reels de Bizzgrowth.** Va de las tomas en crudo al reel terminado:
- subtítulos animados;
- escenas de gráficos;
- armado;
- revisión fotograma por fotograma.

Cada look es un **estilo** reutilizable.

Se parte siempre de las **tomas en crudo**. Lo puede manejar una persona, pero está pensado para que **Claude Code** haga casi todo: lee `CLAUDE.md` y sigue la guía.

## Qué trae este repo (todo junto)
| Carpeta | Qué es |
|---|---|
| `kit/`, `docs/`, `proyectos/` | Bizzcut: herramientas de reels, los 6 estilos (`docs/estilos/`) y todos los proyectos con sus fuentes. No van videos, audios, renders, tomas, capturas de pantalla (se regeneran con los `capturar*.js`) ni clones de repos de producto |
| `challenge/` | **AI Challenge** completo: kit (componentes de macOS, VS Code, Safari, Claude Code, motor de animación, `render.js`, montaje en FilmCraft, sonido), editor `estudio/`, referencias y fuentes de cada día. Trae sus skills y agentes en `challenge/.claude/` (`guion-clase`, `videos-soporte`, `montaje-soporte`, `preparar-dia`; `animador`, `guionista`, `revisor-visual`). Para usarlos, abre Claude dentro de `challenge/` |
| `laboratorio/` | Lo propio de OpusVideos: engine-film, bidflow, pruebas de HyperFrames (ver `laboratorio/LEEME.md`) |
| `reel-studio/` (aquí) + `../reel-studio` | Aquí está el estilo medido y su importador. El editor reel-studio completo lo clona e instala `./instalar.sh` al lado, con sus skills (`reel-edit`, `scene-design`, `sound-design`, `support-takes`, `class-video`, `scene-to-ae`) y su conocimiento (`knowledge/recipes`) |

`./instalar.sh` deja todo andando. También ajusta las rutas de los scripts si el repo está en otra carpeta.

## Estilos

| Estilo | Para qué | Cómo se ve |
|---|---|---|
| **caso-cliente** (violeta) | Casos de clientes: qué se le hizo, cómo funciona, el resultado | Subtítulos de 3 niveles con la palabra clave en serif violeta; insignias de vidrio; escenas violeta que muestran el caso real (la bandeja que se llena, el agente respondiendo, la llamada, la cita agendada) |
| **producto-promo** (16:9, corto) | Videos de producto para vender software: el dolor del sector, el producto funcionando (WhatsApp en un iPhone junto al panel real) y el cierre | Mac real en Safari, abre y cierra en el README, zooms limpios, mudo con voz guía y luego la voz real encajada palabra por palabra. Ficha: [docs/estilos/producto-promo.md](docs/estilos/producto-promo.md) |
| **objeto-3d** (imágenes 9:16) | Imágenes de producto para redes: el producto como objeto 3D con un titular-beneficio | Consola o aparato en 3D inclinado, fondos saturados, tarjetas «Tú a Claude», nunca personas. Ficha: [docs/estilos/objeto-3d.md](docs/estilos/objeto-3d.md) |
| **objeto-3d, temporada** (imágenes 16:9) | Imágenes de campaña: invierno, primavera, verano, otoño o la que se arme | Letras hechas del material de la escena, notas a mano, consola realista, nunca personas. Sin Blender. Skill `imagen-temporada`, muestras en `kit/estilos/objeto-3d/estaciones/referencia/` |
| **objeto-render** (imágenes y objetos sueltos) | La evolución de objeto-3d para imagen fija: objetos con luz, metal, vidrio y sombras reales | Parece hecho por un modelo de imagen, con el logo y los textos exactos. Nunca personas. Ficha: [docs/estilos/objeto-render.md](docs/estilos/objeto-render.md) |
| **promo-animada** (9:16, sin personas) | Promo animada de un producto para redes (BizzSound, Open Bot Avatar) | Producto como objeto 3D en movimiento, cámara virtual, solo SFX, sin música ni voz, «Comenta PALABRA». Ficha: [docs/estilos/promo-animada.md](docs/estilos/promo-animada.md) |
| **reel-promo** (9:16, con Dayanne) | Reel promocional que vende algo nuestro con Dayanne hablando | Dayanne protagonista, efectos alrededor y detrás de ella con reel-studio, cortes rápidos, nada sobre la cara. Ficha: [docs/estilos/reel-promo.md](docs/estilos/reel-promo.md) |
| **tutorial-repo** (16:9) | Tutorial de instalar, usar y adaptar un repo o producto | Empieza en GitHub, Mac real a pantalla completa, Claude Code, adaptación real, ritmo lento. Ficha: [docs/estilos/tutorial-repo.md](docs/estilos/tutorial-repo.md) |

Los estilos nuevos van al lado, en `kit/estilos/<nombre>/`. Ver [Agregar un estilo](#agregar-un-estilo).

### caso-cliente

![Subtítulos: original editado a mano frente a la capa del kit](docs/img/subtitulos.jpg)
*Los subtítulos del kit replican los del reel de referencia, medidos sobre sus fotogramas: tipografías, degradado, tamaños y tiempos. En esta imagen el fondo está desenfocado solo para que se vea únicamente la capa del kit; en el reel va sobre la toma en crudo, nítida.*

![Gráficos: antes y ahora](docs/img/antes_despues.jpg)
*Las escenas de gráficos, rehechas: en vez de íconos genéricos, el caso concreto. Laura escribe por Instagram, el agente le responde y agenda; el agente llama a Camila, que dejó sus datos en el anuncio; y el recorrido completo del paciente.*

![Escenas del ejemplo](docs/img/escenas.jpg)

---

## Qué hay aquí

| Carpeta | Qué es |
|---|---|
| `kit/estilos/<estilo>/` | Los estilos. `caso-cliente/` trae `caso.css` (colores, tipografías, vidrio) y `caso.js` (`CC.subtitulos`, `CC.insignia`, íconos) |
| `kit/herramientas/` | `inventario.py` ordena muchas tomas: qué dice cada una y qué frases se repitieron. `armar.py` corta por frases pegado a la voz y arma el reel. `transcribir.py` da tiempos por palabra y un borrador de subtítulos, y verifica el corte. `render.js` convierte HTML a video. `revisar.py` hace hojas de fotogramas |
| `material/` | Donde se suelta el material en crudo (no va al repo) |
| `kit/fuentes/` | Inter y Tinos (licencias libres, ver `kit/fuentes/LICENCIAS.md`) |
| `proyectos/fede/` | **Ejemplo completo del estilo caso-cliente:** el reel de la Clínica Fede (subtítulos y las 3 escenas de gráficos) |
| `proyectos/_plantilla/` | Lo que se copia al crear un reel nuevo (`./nuevo_reel.sh`) |
| `reel-studio/` | Los estilos medidos para **reel-studio** (`st_caso-cliente-violeta`) y su importador |
| `referencia/` | Mediciones del reel de referencia de caso-cliente: tokens de diseño, análisis, transcripción y fotogramas |
| `docs/` | La guía, paso a paso |

## Empezar

```bash
gh repo clone Bizzgrowth/bizzcut
cd bizzcut
./instalar.sh          # ffmpeg, Node, Python, Chrome, dependencias y reel-studio (detalle en INSTALAR.md)
./nuevo_reel.sh mi-reel
```

Después, abre Claude Code en esta carpeta y dile, por ejemplo:

> "Editemos el reel `mi-reel` con el estilo caso-cliente. Las tomas están en `proyectos/mi-reel/tomas/`."

Claude sigue `docs/01-flujo.md`: inventariar el material, cortar, transcribir, subtitular, crear las escenas, armar y revisar.

## La guía

1. [Instalar](INSTALAR.md)
2. [Flujo completo de un reel](docs/01-flujo.md): de las tomas en crudo al `final.mp4`
3. [Subtítulos e insignias](docs/02-subtitulos.md)
4. [Escenas de gráficos](docs/03-escenas.md)
5. [Revisión y reglas contra el desborde](docs/04-revision.md)
6. [reel-studio: cortes, cámara, transiciones, recorte de persona, música y máster](docs/05-reel-studio.md)
7. [Estilo caso-cliente: medidas, paleta y qué se mejoró del original](docs/estilos/caso-cliente.md)

## Agregar un estilo

Un estilo nuevo, por ejemplo para tutoriales, entrevistas o lanzamientos, se arma igual que caso-cliente:

1. **Referencia.** Un reel ya editado que guste. Se mide con reel-studio (`measure_style`) y con fotogramas a resolución completa: tipografías, colores, tamaños, ritmo.
2. **`kit/estilos/<nombre>/`.** Un `.css` con los tokens y un `.js` con sus componentes (subtítulos, insignias, lo que tenga de propio), calibrados lado a lado contra la referencia.
3. **`docs/estilos/<nombre>.md`.** La ficha: medidas, paleta, reglas y qué se mejora del original.
4. **Ejemplo** en `proyectos/<ejemplo>/`, y el estilo de reel-studio exportado en `reel-studio/`.

El flujo (`docs/01-flujo.md`) y las herramientas (`armar.py`, `render.js`, `transcribir.py`, `revisar.py`) son los mismos para todos los estilos.

## Herramientas relacionadas (de Bizzgrowth)

- **[reel-studio](https://github.com/Bizzgrowth/reel-studio):** editor con IA. Aquí se usa para cortar las tomas, punch-ins, transiciones, recorte de persona, música y máster. `instalar.sh` lo descarga junto a este repo.
- **[juez-reels](https://github.com/Bizzgrowth/juez-reels):** critica un reel ya terminado (gancho, ritmo, llamada a la acción) antes de publicarlo.
