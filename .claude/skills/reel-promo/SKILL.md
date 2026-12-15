---
name: reel-promo
description: Edita un reel vertical promocional con una persona hablando a cámara (tomas en crudo), con efectos alrededor y detrás de ella, cortes rápidos y llamada a comentar. Úsala cuando pidan "reel promocional", "reel que enganche", "editar mis tomas" para vender algo propio. Para casos de clientes usa reel-caso-cliente.
---

# Reel promocional con persona

Ficha: `docs/estilos/reel-promo.md`. Muestra: `proyectos/editar-con-claude/` (v3).

## Antes de construir
- **Solo tomas en crudo.** Si el video ya trae subtítulos quemados, pide el original: no se tapan ni se borran.
- **Busca el efecto en reel-studio:** `reel-studio/conocimiento/recipes/` tiene una receta por efecto (texto detrás de la persona, checklist, contador, comentario, antes y después). Nunca desde cero.
- **Muestra referencias** y acuerda una.

## Reglas
- La persona sale en casi todo el reel. Un corte cada 0,5 a 1,2 s.
- **Nada sobre la cara.** Detecta su caja y deja margen. Detrás de ella, solo con recorte limpio.
- Un efecto protagonista a la vez, y que ilustre la palabra que suena.
- Nunca un plano que termine con los ojos cerrados.
- Tomas de distintos días o lugares, no una sola.
- "Cómo se pide" se muestra con la app de Claude, no con una terminal.
- Nada de caricaturas 2D, cuadros a medio armar ni media pantalla vacía.

## Pasos
1. `inventario.py` sobre el material y mapa de qué dice cada toma.
2. Guion visual por frase. Pregunta clave: **¿esto vende?**
3. Corte, recorte de persona y efectos en reel-studio (`docs/05-reel-studio.md`).
4. Efectos de sonido por debajo de la voz, mezcla a −14 LUFS.
5. `revision-final`, mirando cada unión.
