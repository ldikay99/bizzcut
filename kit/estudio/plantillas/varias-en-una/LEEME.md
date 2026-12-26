# Varias en una

Plantilla de unos 25 segundos, sin sonido. Las cosas que hoy se pagan o se hacen por separado caen como bloques de vidrio sobre una mesa. La cámara se detiene en cada una con su palabra. Se apaga la luz, una línea dibuja la solución, se ve funcionando y todo se recoge en el bloque de tu marca, con la palabra para comentar.

Sirve cuando tu oferta es «deja de usar varias cosas y usa una»: un programa, un equipo que hace todos los oficios, un plan que junta servicios, un estudio con todo adentro.

«Tendal» es inventado. Pon tus datos y promete solo lo que tu negocio hace.

## Qué cambiar: solo `pieza.json`

| Campo | Qué es |
|---|---|
| `formato` | `9x16`, `4x5`, `1x1` o `16x9` |
| `marca` | `nombre`, `logo` (SVG o PNG sin fondo) o `icono`, `color` y `tinta` (el color del dibujo sobre ese fondo). La luz del video sale de `color` |
| `pregunta` | La frase de entrada. Hasta 9 palabras se lee cómoda |
| `cosas` | De 2 a 5. Cada una con `palabra`, `icono` o `logo`, `color` y `tinta` |
| `solucion.se_dibuja` | La imagen que aparece dibujada con luz, y su frase |
| `solucion.de_cerca` | Opcional. La imagen de cerca: `focos` (dónde mira), `toca` (dónde se toca), `cambia` (cómo queda después) y dos renglones |
| `solucion.en_uso` | Opcional. De 1 a 3 `tomas` con fotos o videos tuyos, y una frase |
| `solucion.ventana` | `tipo`: `navegador`, `telefono` o `marco`. También `archivo`, `titulo`, `direccion` y `texto` |
| `cierre` | `lema` y `llamada`. Usa solo la palabra que vayas a responder |
| `mesa` | `material`: `nogal`, `roble` o `negra`. `hoja`: `cuentas`, `plano` o una imagen tuya. `lapiz`: un color |
| `tiempos.palabra` | Segundos que se queda la cámara en cada cosa |
| `colores` | Opcional: `luz`, `resalte` y `fondo`, si no quieres los de la marca |
| `tipografia` | Opcional: `titulos` y `apoyo`, con la ruta de tu letra |
| `variantes` | Otras versiones: solo lo que cambia |

- Los iconos disponibles están en `kit/estilos/cine-producto/iconos/`. Se escribe el nombre sin `.svg`.
- Entre `*asteriscos*` va lo resaltado. Una frase en lista, `["uno", "dos"]`, respeta esos renglones.
- `focos` y `foco` son `[x, y, acercamiento]`; `toca` es `[x, y]`. `x` y `y` van de 0 a 1 desde la esquina de arriba a la izquierda.
- Cualquier imagen puede ser un video `.mp4`. Para `se_dibuja` sirve mejor una imagen vertical o casi cuadrada, con bordes claros.
- `"dura": 5` dentro de una parte de `solucion` la alarga. Lo demás se acomoda solo.
- Usa logos de otras empresas solo si tienes permiso. Con un icono y la palabra se entiende igual.

## Un pedido listo para pegar

> Usa la plantilla `varias-en-una` para mi negocio. Cambia solo `pieza.json`. Me llamo «Casa Nogal», remodelo casas y el logo está en `logo.svg`. Color: naranja #FF9A4D. Hoy la gente contrata por separado muros, agua, luz, pintura y planos; yo entrego todo. Usa mis fotos `casa.jpg` y `sala.jpg` y el video `obra.mp4`. Mesa de roble con un plano encima. Quiero que comenten CASA. Revisa la pieza, corrige lo que avise y muéstrame los cuadros antes de exportar.

## Cómo se ve y se exporta

```
node kit/estudio/estudio.mjs revisa   <carpeta>
node kit/estudio/estudio.mjs hoja     <carpeta>
node kit/estudio/estudio.mjs borrador <carpeta>
node kit/estudio/estudio.mjs final    <carpeta>
```

La revisión avisa si una frase no cabe, no se alcanza a leer o se pierde sobre la imagen, y si falta un archivo. Si es por la imagen, cambia el `foco` o usa una más oscura.

## Qué no tocar

Los archivos `.js` y `video.html`. Ahí están la caída de los bloques, la cámara, la luz y los tiempos, que se calculan solos según cuántas cosas pongas.

Necesita un computador con tarjeta gráfica. Exportar en tamaño completo tarda bastante más que el borrador.
