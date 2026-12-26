---
name: reel-caso-cliente
description: (Bizzcut) Edita un reel vertical de caso de cliente con el estilo caso-cliente (violeta) a partir de tomas en crudo (corte, transcripción, subtítulos de 3 niveles con insignias, escenas de gráficos con el caso concreto, armado y revisión con fotos). Úsala cuando pidan editar, subtitular, armar o mejorar un reel "estilo caso cliente", "como el de Fede" o "estilo violeta".
---

# Editar un reel de caso de cliente

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha: `docs/estilos/caso-cliente.md`. Muestra: `proyectos/fede/` (subtítulos y tres escenas). Sigue `docs/01-flujo.md` en orden. Los comandos van desde la raíz del repo, con `source .venv/bin/activate` para los de Python (si falta `.venv/`, corre `./instalar.sh`).

«Quien pidió el reel» es la persona que graba o encarga: se le muestran el mapa y la tabla antes de construir. Lo esencial:

1. **Prepara.**
   - `./nuevo_reel.sh <nombre>` si no existe la carpeta.
   - Confirma que `proyectos/<r>/tomas/` tiene **tomas en crudo**, sin subtítulos quemados. Si solo hay un video editado, detente y pide las tomas.
2. **Corta.**
   - Con muchas tomas, primero `python kit/herramientas/inventario.py material/<sesión>`. Lee `material/<sesión>/_inventario/inventario.md`, arma el mapa del material (qué frase va, qué versión de las repetidas) y muéstraselo a quien pidió el reel. Después corta por frases (`"frases": [...]` en `proyectos/<r>/montaje.json`).
   - Con poco material: `python kit/herramientas/armar.py proyectos/<r>/montaje.json --solo-corte`.
   - Con mucho, usa reel-studio (`docs/05-motor.md`) y exporta sin subtítulos.
   - Anota la duración exacta que imprime.
3. **Transcribe el corte:** `python kit/herramientas/transcribir.py proyectos/<r>/salida/corte.mp4 proyectos/<r>`. Si dice `⚠`, revisa esas uniones antes de seguir. Corrige nombres y términos en `palabras.json` y en el borrador.
4. **Guion visual.** Una tabla de tramos con qué se dice y qué se ve: cámara, B-roll o escena.
   - Va escena cuando se explica **cómo funciona** algo; se muestra el caso concreto.
   - Pregunta los datos reales que falten: nombres, mensajes, horas, cifras. No se inventan.
   - Muestra la tabla antes de construir.
5. **Subtítulos** en `proyectos/<r>/capa_subs.html` (API en `docs/02-subtitulos.md`).
   - Bloques de 1 a 4 palabras, con la clave = sustantivo o verbo con más peso.
   - El invitado, con `invitado: true`.
   - Insignias cuando se nombra un objeto o lugar.
   - Saca los bloques de los tramos con escena.
   - Pon `data-duration` igual al corte.
   - Revisa con `--fotos` y renderiza con `--alfa`.
6. **Escenas.** Parte de `proyectos/fede/escena_*.html` o de `proyectos/_plantilla/escena_plantilla.html`. Cumple las reglas de `docs/03-escenas.md`:
   - sin `tl.call` ni `onUpdate`;
   - sin desbordes;
   - nunca más de 2,5 s sin cambio;
   - una franja de subtítulos.

   Revisa con `--fotos` en cada cambio y en el último fotograma, y después renderiza.
7. **Arma.** Completa `encima`, `destellos` y `capa` en `montaje.json`, y corre `python kit/herramientas/armar.py proyectos/<r>/montaje.json --rapido`.
8. **Revisa.**
   - `python kit/herramientas/revisar.py proyectos/<r>/salida/final.mp4` (hoja), con `--uniones t1,t2` en cada corte y escena, `--en <segundo> --grande` donde haya texto chico y `--zonas` para las zonas seguras.
   - Corrige y repite.
   - Al final, `armar.py` sin `--rapido`.
9. **Entrega.** Da la ruta completa de `salida/final.mp4` y di qué revisaste y qué no pudiste comprobar. Si ya existe un `final.mp4` entregado, guarda el nuevo como `final_v2.mp4`.
