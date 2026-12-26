---
name: tutorial-producto
description: Crea un tutorial 16:9 que muestra cómo instalar, usar y adaptar un repo o producto en una Mac realista, siguiendo una voz frase por frase. Úsala cuando pidan "tutorial", "cómo se instala", "enseñar a usar" o "mostrar cómo se personaliza" un producto.
---

# Tutorial de producto

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha: `docs/estilos/tutorial-repo.md`. Muestras: `proyectos/tutorial-crm/` (v3) y `proyectos/tutorial-bizzcut/`.

## Arco
GitHub → clonar → Claude Code instala y resuelve un error → el producto andando → **se adapta de verdad a otro negocio** → prueba → cierre.

## Reglas
- Abre directo en el README. Sin gancho, sin imagen borrosa, sin zoom gigante.
- La adaptación cambia el producto: nombre, logo, colores, letra, módulos, catálogo y tono. Cambiar el nombre y un color no es adaptar.
- Pantallas a tamaño completo, zooms suaves y ritmo lento. Nada congelado más de 3 s.
- Nunca se ve una clave.

## Pasos
1. Guion **continuo**, en un solo texto. La voz la elige la persona (`docs/voz.md`) y se graba o se genera de una vez, no por bloques. Lo que va en pantalla, en otra sección.
2. Transcribe la voz real y amarra cada cambio a la palabra que lo dice (`kit/herramientas/voz_real/LEEME.md`).
3. Escenas con los componentes de Mac de `challenge/kit/` (Safari, VS Code, Finder, Claude Code): empieza por `challenge/kit/README.md` y parte de las escenas de `proyectos/tutorial-bizzcut/`.
4. Render por escenas con `kit/herramientas/turno.sh video node kit/herramientas/render.js … --cpu --workers 1`, mezcla a −14 LUFS (skill `sonido-y-voz`) y `revision-final`.
