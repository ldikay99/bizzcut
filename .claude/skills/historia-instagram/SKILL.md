---
name: historia-instagram
description: Diseña historias de Instagram (1080×1920): una sola o una secuencia de 3 a 5, con espacio para el sticker (encuesta, pregunta, enlace, cuenta regresiva) y texto mínimo. Úsala cuando pidan "una historia", "stories", "una secuencia para historias", "anunciar algo hoy" o "una encuesta".
---

# Historia de Instagram

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Una historia se ve durante pocos segundos, casi siempre sin sonido, y desaparece en 24 horas. Una idea, una acción, letra grande.

## Medidas (1080×1920)
- **Zona útil:** de (64, 270) a (940, 1440). Es la tabla única de `docs/06-piezas-html.md`: arriba tapa el nombre y la barra de avance; abajo, la caja de respuesta.
- **Hueco para el sticker:** resérvalo en el diseño (unos 700×260 px) y márcalo en la entrega. El sticker lo pone quien publica, en la app: no se dibuja uno falso.
- Texto: titular de 90 px o más, apoyo de 44 px o más. Máximo 12 palabras por historia.

## Tipos
| Tipo | Estructura |
|---|---|
| Aviso del día | Una historia: qué, cuándo y hueco para enlace o «envía mensaje» |
| Encuesta | Una pregunta de dos opciones y hueco para el sticker |
| Secuencia | 1 gancho → 2 y 3 desarrollo → 4 llamada a la acción |
| Cuenta regresiva | Qué llega y hueco para el sticker de cuenta regresiva |
| Detrás de cámaras | Foto o video real del cliente con un rótulo mínimo |

## Pasos
1. **Qué acción se busca:** responder, votar, tocar el enlace, escribir. De ahí sale el sticker.
2. **Texto primero:** una línea por historia. Si son varias, cada una debe entenderse sola: mucha gente entra por la mitad.
3. **Estilo:** el del resto de la campaña, simplificado. Para avisos, `editorial-suizo` o `semitono-retro`; para consejos, `cuaderno-marcador`; para producto, `papel-recortado` u `objeto-3d`. Con foto, la skill `imagen` en `f-9x16`.
4. **Compón** copiando el `ejemplo_video.html` del estilo (ya respeta la zona). Añade `class="pz-guias"` a la raíz para ver las zonas y quítala antes de sacar la pieza.
5. **Fija o con movimiento:** fija (imagen) dura 5 s en pantalla; con movimiento, de 4 a 8 s y que el texto quede quieto al menos 2 s.
6. **Secuencia:** mismo fondo y misma posición del titular en todas; cambia una sola cosa por historia.
7. Entrega `01.jpg`… en orden y una nota: «en la 2 va la encuesta, opciones: …; en la 4, el sticker de enlace».

## Ejemplo
**Bien** (café, tres historias):
1. «¿Ya probaste el doble?» (afiche `semitono-retro`, sin más texto)
2. «¿Con leche o solo?» + hueco para la encuesta
3. «Hoy hasta las 7» + hueco para «envía mensaje»

**Mal:** el post del feed encogido en el centro con bordes de color, seis líneas de texto a 28 px, el teléfono escrito abajo (queda tapado por la caja de respuesta) y un botón dibujado que no se puede tocar.

## Revisión
- [ ] Nada importante fuera de la zona útil (se ve con `pz-guias`).
- [ ] Una idea y una acción por historia.
- [ ] El hueco del sticker existe y no tapa el titular.
- [ ] Ningún botón, encuesta o enlace falso dibujado.
- [ ] Se lee a un brazo de distancia: titular de 90 px o más.
- [ ] En una secuencia, cada historia se entiende sola.
- [ ] La nota de entrega dice qué sticker va en cuál.
