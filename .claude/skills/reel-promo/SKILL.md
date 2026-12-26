---
name: reel-promo
description: Edita un reel vertical promocional con una persona hablando a cámara (tomas en crudo), con efectos alrededor y detrás de ella, cortes rápidos y llamada a comentar. Úsala cuando pidan "reel promocional", "reel que enganche", "editar mis tomas" para vender algo propio. Para casos de clientes usa reel-caso-cliente.
---

# Reel promocional con persona

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha: `docs/estilos/reel-promo.md`. Muestra: `proyectos/editar-con-claude/` (v3).

## Antes de construir
- **Solo tomas en crudo.** Si el video ya trae subtítulos quemados, pide el original: no se tapan ni se borran.
- **¿No hay tomas?** Se arma con un avatar reemplazable y se entrega con el guion (`CLAUDE.md`, «Tres pasos, en este orden»).
- **Busca el efecto en reel-studio:** `reel-studio/conocimiento/recipes/` tiene una receta por efecto (texto detrás de la persona, checklist, contador, comentario, antes y después) y `reel-studio/skills/reel-edit/` explica el flujo. Nunca desde cero. El editor en sí se instala aparte, en `../reel-studio` (`./instalar.sh`; ver `docs/05-motor.md`).
- **Muestra referencias** y acuerda una.

## Reglas
- La persona sale en casi todo el reel. Un corte cada 0,5 a 1,2 s.
- **Nada sobre la cara.** El motor detecta su caja; si no está instalado, pide el sí e instálalo. Detrás de ella, solo con recorte limpio.
- Un efecto protagonista a la vez, y que ilustre la palabra que suena.
- Nunca un plano que termine con los ojos cerrados.
- Tomas de distintos días o lugares, no una sola.
- "Cómo se pide" se muestra con la app de Claude, no con una terminal.
- Nada de caricaturas 2D, cuadros a medio armar ni media pantalla vacía.

## Pasos
1. `python kit/herramientas/inventario.py material/<sesión>` (con `source .venv/bin/activate`) y mapa de qué dice cada toma. Gancho y guion: skill `guion-video-corto`.
2. Guion visual por frase: es el storyboard. Pregunta clave: **¿esto vende?** Aprobado, variantes de las escenas clave; elige la persona.
3. Corte, recorte de persona y efectos en reel-studio (`docs/05-motor.md`).
4. Transcripción corregida antes de los subtítulos, y solo los extras que pida (`docs/voz.md`, sección 2). Voz limpia y mezcla a −14 LUFS, con la skill `sonido-y-voz`. Efectos, solo si los piden y por debajo de la voz.
5. `revision-final`, mirando cada unión. Texto de la publicación: skill `texto-publicacion`.
