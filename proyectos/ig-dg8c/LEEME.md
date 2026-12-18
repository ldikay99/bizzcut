# Réplica del formato «editor en vivo» (enlace de Instagram)

**Referencia:** `ref/original.mp4` (1080×1920, 15,6 s, 30 fps). Metadatos en `ref/original.info.json`; la transcripción por palabra, en `ref/palabras.json`. `ref/` no va al repo.

## Qué es el formato
Todo el video es la **ventana de un editor** que muestra cómo la IA editó una toma cruda.
- **Gancho:** arriba, el comentario de un seguidor.
- **PROGRAM (AFTER):** el video editado. Una cámara 3D vuela entre 9 estaciones con desenfoque de movimiento. En cada una, la persona va recortada sobre otro fondo y la palabra clave grande, en azul, rebota entera **detrás** de ella; las palabras de enlace salen chicas y blancas. En la estación 8 hay un **carrusel**: tarjetas de video que giran alrededor, como un carrusel de caballitos, intercaladas con mini líneas de tiempo.
- **CLAUDE CODE:** el pedido, las skills, el código con la línea viva, el render y la CPU.
- **SOURCE (BEFORE):** la toma cruda, en blanco y negro.
- **Línea de tiempo:** pistas y cabezal sincronizados.

## Cómo está hecho (v2)
- **Fondos:**
  - `gen/s1…s9`: generados con Nano Banana (`kit/imagenes/generar.py`).
  - `gen/microfono_rec.png`: micrófono generado y recortado con `foto.py recorta`.
  - Billetes: el billete de un dólar de EE. UU., de dominio público (Wikimedia Commons).
- **Persona:**
  - `material/hojas/persona*`: la toma pasada a hojas con `kit/estilos/comun/hoja_video.py`. Va en todas las estaciones, en su tiempo real, porque es una sola toma.
  - `material/hojas/fuente*`: la misma toma en blanco y negro para el panel SOURCE.
- **Carrusel:** `material/hojas/reel0…7`, trozos de nuestros reels (sin personas) que corren dentro de las tarjetas.
- **Música:** fuera. `musica.py` (stems de Synthwave Flashback 3 por capas) sonó «pésimo y muy fuerte»; desde v3 va solo con efectos. Se deja el archivo como muestra de lo que no funcionó.
- **Efectos:** `sonido.json`, con Boom Library Casual UI más el banco propio.
- **Licencias:** las librerías de sonido son licencias del usuario y no van al repo.

## Toma de prueba
«Man talking head-on on a chroma background», de Mixkit (Mixkit Stock Video Free License, uso comercial sin crédito): https://mixkit.co/free-stock-video/man-talking-head-on-on-a-chroma-background-28287/. Solo demuestra el recorte; en la pieza real va la toma propia.

## Meter tu toma
```
python3 ../../kit/estilos/comun/hoja_video.py TU_TOMA.mp4 material/hojas/persona --recorte W:H:X:Y --ancho 480 --dur 15.6 [--croma 0xRRGGBB | --ia]
python3 ../../kit/estilos/comun/hoja_video.py TU_TOMA.mp4 material/hojas/fuente --recorte 4:3 --ancho 306 --gris --dur 15.6 --por-hoja 120
```
- `--croma` si es pantalla verde (el color se mide en un cuadro); `--ia` para quitar cualquier fondo.
- El recorte deja a la persona de la cintura para arriba, en un cuadro de proporción 480:494.
- Después se cambian los textos: el comentario, la marca de la app (`.cab .marca`), el pedido y las palabras con sus tiempos (`PAL`, `grande()` y `chica()`). Las palabras se sacan con `transcribir.py`.

## Salida (`salida/`)
- `editor_en_vivo_demo_v3.mp4`, `editor_en_vivo_guia_v3.mp4`, `editor_en_vivo_huecos_v3.mp4`: la toma de prueba, las siluetas y los huecos; solo efectos, sin música (`mezcla_v3_sin_musica.wav`).
- `comparativa_v2.mp4`: al lado del original (aún con la música de v2).

v1 (todo dibujado con CSS) queda en `versiones/v1_replica/`.
