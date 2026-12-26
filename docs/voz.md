# Voz: la elige la persona

Ningún servicio de voz viene por defecto. Si la pieza necesita voz, se muestran las opciones de abajo, de la gratis a la de pago, y **elige quien pidió el video**. La IA puede recomendar una; no la usa, no instala nada ni gasta créditos hasta que le digan que sí. Si nadie pidió voz, la pieza va muda.

## 1. Las opciones

| Opción | Cuesta | Cuándo conviene | Qué hace falta |
|---|---|---|---|
| **Sin voz,** solo textos en pantalla | Nada | Se ve sin sonido: casi todos los reels | Nada |
| **Su propia voz,** grabada con el celular | Nada | La marca es la persona; suena de verdad | El guion completo y un lugar en silencio |
| **Sus tomas en crudo,** donde ya habla | Nada | Ya se grabó | Los archivos originales (sección 2) |
| **Voz de IA gratis,** en su computador | Nada, pero hay que instalarla | No quiere grabarse ni pagar | Su sí para instalarla, y una licencia que permita uso comercial |
| **Voz de IA de pago** | Según el plan | Quiere una voz más natural o la suya clonada | Su cuenta y su clave, con el servicio que ya use o prefiera |

Cómo ofrecerlas, en una sola pregunta: «¿Va sin voz, con la tuya grabada en el celular, o con una voz de IA? Hay gratis y de pago. Yo la haría con la tuya».

- **Gratis no siempre es para vender.** Antes de usar una voz de IA, lee su licencia o su plan en la página oficial y dilo. Ejemplo: el plan gratis de ElevenLabs es para uso no comercial y pide mencionarlos; el uso comercial entra con los planes de pago.
- **No digas un precio de memoria:** cambia. Míralo en la página oficial el mismo día.
- **La voz de alguien, solo con su permiso.** Ni clonada ni imitada. Las claves van fuera del repo.
- **Que la oiga antes.** Una frase corta de prueba con 2 o 3 voces; elige la persona y después se genera todo.

**Cualquier opción se puede usar.** `kit/herramientas/voz.py` ya trae conectado ElevenLabs. Si eligen otra, gratis o de pago, se instala y se conecta (`CLAUDE.md`, «Si falta algo, se instala»); no se le cambia por la que ya está. Con el audio listo, se transcribe y la animación se amarra a él (`kit/herramientas/voz_real/LEEME.md`).

**Mientras llega la voz real,** el video avanza con los tiempos del guion (unas 2,5 palabras por segundo). Una voz guía de IA es opcional, sigue la misma regla y nunca se entrega sin que lo aprueben.

## 2. Si ya se grabó y manda las tomas en crudo

Primero se escucha todo y se deja limpio; después se agrega **solo lo que la persona pida**.

**Siempre:**
1. **Inventario y corte:** la mejor repetición, sin silencios ni arranques falsos (`docs/01-flujo.md`).
2. **Transcripción** del corte, con el segundo de cada palabra (`transcribir.py`).
3. **Corrección, antes de los subtítulos.** Se revisan nombres, marcas, cifras, tildes, signos y términos en inglés. Lo dudoso se le muestra a la persona con su segundo: «En el 0:14 oigo «Laureles», ¿es así?». Se corrige cómo está escrito, nunca lo que dijo. Se cambia la palabra y se conserva su tiempo.

**Lo que pida, de a uno y en este orden:**

| Dice algo como… | Se hace |
|---|---|
| «Ponle subtítulos» | Subtítulos con el texto ya corregido (`docs/02-subtitulos.md`) |
| «Esa palabra está mal» | Se corrige en la transcripción y en los subtítulos, y se busca si se repite |
| «Se oye mal», «hay ruido» | Limpieza y nivel de **su** voz. No se reemplaza por una de IA |
| «Quita esa parte», «más corto» | Corte por frases, y se transcribe otra vez |
| «Muestra lo que digo» | Gráficos, pantallas o B-roll sobre esa frase |
| «Texto detrás de mí», «acércame» | Recorte de persona y cámara (`docs/05-motor.md`) |
| «Efectos», «música» | Skill `sonido-y-voz` |
| «Me equivoqué al decirlo» | Otra toma de esa frase. Voz de IA con su timbre, solo si lo propone o lo acepta |

Si solo pidió subtítulos, se entregan subtítulos. Lo demás se ofrece en una línea al final y no se hace sin un sí. Los cambios de imagen que pida pasan por sus tres pasos (`CLAUDE.md`).
