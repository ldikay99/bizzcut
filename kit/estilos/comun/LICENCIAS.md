# Licencias de los estilos en HTML: fuentes y GSAP

Todas se descargaron de Google Fonts (subconjunto latino, `.woff2`) y permiten uso comercial y redistribución.

| Estilo | Archivo (`kit/estilos/<estilo>/fuentes/`) | Fuente | Licencia |
|---|---|---|---|
| editorial-suizo | `archivo-var.woff2` | Archivo (Omnibus-Type) | SIL OFL 1.1 |
| papel-recortado | `bricolage-var.woff2` | Bricolage Grotesque (Mathieu Triay) | SIL OFL 1.1 |
| collage-fotos | `slab`, `bowlby`, `titan`, `chango` y `caveat-brush` (`.ttf`) | Alfa Slab One, Bowlby One, Titan One, Chango, Caveat Brush | SIL OFL 1.1 |
| cuaderno-marcador | `permanent-marker.woff2` | Permanent Marker (Font Diner) | Apache 2.0 |
| cuaderno-marcador | `caveat-var.woff2` | Caveat (Impallari Type) | SIL OFL 1.1 |
| datos-historia | `source-serif-var.woff2` | Source Serif 4 (Adobe) | SIL OFL 1.1 |
| datos-historia | `plex-sans-400.woff2`, `plex-sans-600.woff2`, `plex-mono-500.woff2` | IBM Plex Sans y Mono (IBM) | SIL OFL 1.1 |
| semitono-retro | `alfa-slab-one.woff2` | Alfa Slab One (JM Solé) | SIL OFL 1.1 |
| semitono-retro | `barlow-condensed-600.woff2`, `barlow-condensed-800.woff2` | Barlow Condensed (Jeremy Tribby) | SIL OFL 1.1 |
| interfaz-ampliada | `instrument-serif.woff2`, `instrument-serif-italic.woff2` | Instrument Serif (Instrument) | SIL OFL 1.1 |
| interfaz-ampliada | `inter-400…700.woff2` | Inter (Rasmus Andersson) | SIL OFL 1.1 |
| isometrico | `outfit-var.woff2` | Outfit (Rodrigo Fuenzalida) | SIL OFL 1.1 |
| cine-producto | `jakarta-600.woff2`, `jakarta-800.woff2` | Plus Jakarta Sans (Tokotype) | SIL OFL 1.1 |
| objeto-3d | `jbmono-600.woff2` | JetBrains Mono (JetBrains) | SIL OFL 1.1 |
| explicador-tarjetas | `inter-var.woff2`, `poppins-600.woff2`, `caveat-brush.ttf` | Inter (Rasmus Andersson), Poppins (Indian Type Foundry), Caveat Brush (Impallari Type) | SIL OFL 1.1 |

**Imágenes (`kit/imagenes/fuentes/`):** Anton, Big Shoulders Display, Bodoni Moda, Jost, Fraunces, Unbounded, Dela Gothic One, Work Sans y DM Mono, todas SIL OFL 1.1; Special Elite, Apache 2.0. Fotos de muestra: CC0, ver `kit/imagenes/fotos/CREDITOS.md`.

**cine-producto:** three.js (MIT, `vendor/three/LICENSE`) e iconos de Lucide 1.96.0 (ISC, con partes MIT de Feather, `iconos/LICENSE`). Blender (`bpy`, GPL) se descarga al instalarse, no va en el repo; los videos que salen de él son tuyos.

**Modelos de `foto.py`** (se descargan al usarse, no van en el repo): BiRefNet, MIT; IS-Net (DIS), Apache 2.0; LaMa, Apache 2.0.

## GSAP

- **Qué se incluye:** `kit/estilos/comun/gsap.min.js`, **GSAP 3.14.2** (solo el núcleo, sin plugins). Su cabecera dice: «Copyright 2025, GreenSock. All rights reserved. Subject to the terms at https://gsap.com/standard-license». Es copia del archivo que ya estaba en `challenge/kit/recursos/gsap-3.14.2.min.js`.
- **Licencia oficial:** https://gsap.com/standard-license («Standard "No Charge" GSAP License», de Webflow). Leída el 2026-12-15; la página indica vigencia desde el 30 de abril de 2025 y última modificación el 30 de mayo de 2025. No es una licencia de código abierto (no es MIT).

Lo que dice, según esa lectura:

| | |
|---|---|
| **Permite** | Usar, reproducir, mostrar e implementar GSAP sin costo, también en proyectos comerciales, «en cualquier sitio web, aplicación web o interfaz digital». |
| **Prohíbe** | Usarlo en «herramientas que permiten a los usuarios construir animaciones visuales sin código» cuando eso ayude de forma material a una solución que compita con las funciones de animación visual de Webflow, salvo permiso escrito. También quitar o alterar sus avisos de propiedad y hacer ingeniería inversa para crear productos competidores. |
| **No dice** | Si se puede **redistribuir el archivo dentro de un producto que se vende** (un repo o kit de pago). La concesión habla de usar e implementar; la redistribución dentro de un producto de terceros no aparece nombrada. |

**Dos dudas que no están resueltas y que no se interpretan a favor:**
1. **Redistribución.** Vender BizzCut con `gsap.min.js` dentro es redistribuirlo. La licencia leída no lo autoriza de forma expresa. Mientras no haya respuesta escrita de GSAP/Webflow, se debe tratar como **no confirmado**.
2. **Uso prohibido.** BizzCut es una herramienta con la que alguien pide animaciones a una IA sin escribir código. No es un constructor visual como Webflow, pero la cláusula habla de «herramientas que permiten construir animaciones visuales sin código», y decidir si BizzCut cae ahí le toca a quien concede la licencia, no a nosotros.

**Qué hacer antes de vender:** leer el texto completo en el enlace (esta nota es un resumen, no asesoría legal) y, si la duda sigue, escribir a GSAP/Webflow. Salidas que no dependen de esa respuesta:
- no incluir el archivo y que `instalar.sh` lo descargue de la fuente oficial en el computador de quien compra (resuelve la duda 1, no la 2);
- cambiar el motor por la Web Animations API del navegador o por una línea de tiempo propia: los estilos solo usan `gsap.timeline`, `to`, `fromTo`, `set` y curvas de entrada y salida.

No se debe borrar ni editar la cabecera del archivo.

Los negocios de los ejemplos (Barro Lento, La Huerta de Lola, Verde Vivo, La Espiga, Café Cometa, Turnito, Barbería Don Filo, Envíos Colibrí, Agenda Ejemplo, Brasa Ejemplo, Obra Ejemplo) son inventados. Sus datos y nombres de personas también.
