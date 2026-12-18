# El motor (`motor/`)

`motor/` es reel-studio dentro de este repo, con todo su historial (`git log -- motor`). Ya no hace falta un repo aparte: el kit y el motor viven juntos.

El kit hace las piezas en HTML + GSAP (`render.js`). El motor hace lo que necesita **ver o entender la toma**: dónde está la persona, su recorte, la profundidad, los objetos, los cortes, el sonido y el máster. También trae un editor web con IA y un servidor MCP.

## Instalar

Lo hace `./instalar.sh`. A mano:

```bash
cd motor && PIP_USER=0 PIP_CONFIG_FILE=/dev/null python3 setup_env.py   # venv, modelos, editor (la primera vez tarda)
cd .. && ./kit/motor/importar_estilo.sh                                  # estilo medido st_caso-cliente-violeta
```

- Los modelos van en `motor/vendor/models/` y **no** entran al repo. Están en `motor/models.json` y se bajan con `motor/tools/fetch_models.py`.
- Todo lo del motor se corre con su propio Python: `motor/.venv/bin/python -m studio <comando>`, desde `motor/`.
- Para comprobar la máquina: `python -m studio doctor`.

## Qué puede hacer (y cuándo usarlo desde el kit)

| Comando (`python -m studio …`) | Qué hace | Úsalo en el kit cuando… |
|---|---|---|
| `track <video>` | Recorte de la persona en cada cuadro (RVM u ormbg), estable en el tiempo, más la cara | quieras el **texto detrás de la persona** en video, o cambiar el fondo |
| `body track\|at\|space\|zones\|see <video>` | Esqueleto, manos, gestos (apunta, palma, puño), zonas libres y **dónde cabe un gráfico** sin tapar cara, pecho ni manos | ubiques títulos y tarjetas sobre una toma real; un gesto puede ser el momento de un golpe |
| `depth map\|at\|see\|still <video>` | Qué tan cerca está cada parte de la imagen | pongas un título entre la pared y la persona o la mesa, o hagas un foco que se mueve |
| `objects track\|see\|remove <video>` | Recorta y sigue cualquier objeto (laptop, producto, casco); también lo borra | pongas un **título detrás de un objeto** o escondas algo de la toma |
| `chroma analyze <video>` | Mide una pantalla verde o azul: su color, si la luz es pareja, un cuadro vacío | la toma es de croma (`hoja_video.py --croma` usa ese color) |
| `analyze <video>` | Transcripción, tomas, silencios y hojas de contacto | el paso 1 de cualquier reel con tomas en crudo |
| `cut` / `render` | Corta silencios y repeticiones; efectos, cámara, color, sonido y máster sobre la toma | el corte y la cámara de un reel de cabeza parlante |
| `reference <archivo> <dir>` | Entiende un video de referencia: tomas, transiciones, ritmo, paleta, audio y estructura | **copiar un formato**: corre esto junto a las hojas de fotogramas |
| `listen describe\|match\|find\|compare\|timeline\|check` | Los oídos medidos: eventos, sincronía con los cortes, niveles, huecos y un veredicto con arreglos | revisar el diseño de sonido **antes** de entregar |
| `sound` / `sfx` / `music` / `master` / `voice` | Banco propio de sonidos (sintetizados y CC0), música, máster y limpieza de voz | el sonido de una pieza sin librerías del usuario |
| `emoji png\|sheet` | La biblioteca de emojis y stickers propia como PNG | stickers en un reel |

Tienen sus reglas en `motor/docs/AI.md` y 70 recetas en `motor/knowledge/recipes/`. Algunas: `title-behind-an-object`, `depth-cards`, `kinetic-hook`, `stat-punch` y `format-teardown`.

## Texto detrás de la persona (el truco más visto en cabeza parlante)

Se arma con tres capas en el HTML:
1. Abajo, la toma.
2. En medio, los títulos.
3. Encima, **la misma toma con la persona recortada**, con el mismo movimiento.

Cómo se hace el recorte según la toma:
- **Foto fija** (por ejemplo, una persona generada): `kit/imagenes/foto.py recorta toma.png toma_rec.png --entera`. Con `--entera`, el lienzo queda del mismo tamaño y el recorte calza encima.
- **Video:** `motor/.venv/bin/python kit/estilos/comun/hoja_video.py toma.mp4 dir/toma_rec --ia`. Usa el recorte de video del motor. Se pone encima de la hoja normal de la misma toma.
- **Detrás de un objeto o de un plano:** `objects` o `depth` del motor (receta `title-behind-an-object`).

Muestra: `proyectos/ig-dg5c/reel.html`, en las capas `#detras` y `#recorte`. A cada toma se le aplica el mismo movimiento que a su recorte (`s + ', ' + s + '-r'`).

## Skills del motor

Están enlazadas en `.claude/skills/motor-*`:
- `reel-edit`
- `sound-design`
- `scene-design`
- `support-takes`
- `class-video`
- `scene-to-ae`: pasa una escena a After Effects; es interna.

Varias trabajan por MCP con el editor abierto:

```bash
cd motor/server && pnpm start                                           # editor en http://127.0.0.1:5178
claude mcp add --transport http reel-studio http://127.0.0.1:5178/mcp   # una sola vez
```

Antes de editar con el editor, llama a `get_guide`.

## El oído del kit y el del motor

- `kit/oido/` **copia el diseño de sonido de una referencia**: separa, detecta efectos y elige en las librerías del usuario.
- `motor` `listen` **revisa una mezcla**. Sabe dónde cae cada sonido contra cada corte y tiene reglas de colocación medidas: un tap se adelanta unos 60 ms al corte, el pico de un whoosh cae unos 37 ms después y el pico de un riser unos 23 ms antes.

Se usan los dos: primero el del kit para diseñar y después `listen check` para revisar.

## Estilo medido `st_caso-cliente-violeta`

El reel de Fede, medido:
- ritmo: 7,4 cortes por minuto y 191 palabras por minuto;
- transiciones: 40 % flash, 40 % corte y 20 % zoom.

Se importa con `kit/motor/importar_estilo.sh` y se aplica con `apply_style` (`suggest` o `apply`).

Si el editor también pone subtítulos, se exporta **sin** ellos (`parts` sin captions): los del kit van encima en el armado y si no saldrían duplicados.

## Del motor al kit

1. En el motor: abrir las tomas, cortar, encuadrar, transiciones y recorte. Exportar sin subtítulos, con el preset `reels-1080`.
2. Copiar el export a `proyectos/<reel>/tomas/corte.mp4` y usarlo como una sola toma en `montaje.json` ([01-flujo.md](01-flujo.md), paso 1A).
3. `armar.py` normaliza a −14 LUFS igual. Si la música ya se puso en el motor, no se agrega `"musica"` en `montaje.json`.

## Reglas del motor que siguen valiendo

- El video original nunca se modifica.
- Los modelos con licencia GPL, como RVM, son solo para uso interno.
- Nada de terceros entra sin una licencia que lo permita.
- `motor/THIRD_PARTY_NOTICES.md` dice de dónde viene cada cosa.
