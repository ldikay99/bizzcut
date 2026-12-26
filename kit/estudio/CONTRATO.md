# Estudio: cómo está hecho

El motor para piezas generadas (sin cámara). Dos ideas:

1. **La IA describe, no programa.** Una pieza es un archivo de datos, `pieza.json`: textos, escenas, tiempos y estilo. El kit ya trae letras, tarjetas, chats, luz, cámara, objetos y transiciones. Solo se escribe código para lo que de verdad es nuevo.
2. **Nadie captura la pantalla.** La página dibuja en un lienzo y los cuadros van directo al codificador. Varios videos salen a la vez en un mismo computador.

Funciona igual en Windows, Linux y macOS: Node, Chrome o Chromium, y ffmpeg.

## Por qué JavaScript y no otro lenguaje
Medido el 26 de diciembre de 2026 en un portátil sin tarjeta gráfica dedicada y con otros videos exportándose, a 1080×1920:

| Paso | Por cuadro |
|---|---|
| Dibujar la escena de prueba | 1 ms |
| Capturar la pantalla en JPEG, como se hacía | 196 ms |
| Codificar dentro de Chrome, sin captura | 65 ms |

El lenguaje no era el freno; la captura, sí. Además, JavaScript con lienzo y WebGL es lo que mejor escriben las IA y no obliga a compilar nada en cada sistema.

## El acuerdo entre las partes

Cualquier página que cumpla esto se puede exportar, la haya hecho el kit o una IA a mano:

```js
window.pieza = {
  ancho: 1080, alto: 1920, fps: 30, dur: 24.5,   // segundos
  lienzo,                  // HTMLCanvasElement (2D, WebGL o WebGL2) del tamaño exacto
  async listo() {},        // resuelve cuando cargaron letras, imágenes y modelos
  dibuja(t) {},            // pinta el segundo t completo; mismo t, mismo dibujo, en cualquier orden
  escenas: [{ id: '01', a: 0, b: 2.2, nota: 'qué pasa', textos: ['Te escribieron', 'a las 9:40'] }],
  revisa() { return []; }  // avisos: [{ nivel: 'error' | 'aviso', escena, que }]
};
```

- `dibuja(t)` no usa relojes, `Math.random`, `setTimeout` ni estado de llamadas anteriores.
- Si `dibuja` devuelve una promesa, se espera.
- La página acepta en la dirección `?estilo=B`, `?formato=9x16|16x9|1x1|4x5` y `?escala=0.5`.
- Las composiciones viejas de HTML y GSAP siguen con `kit/herramientas/render.js`.

### Una pieza con su propia página
Si el dibujo no cabe en las escenas del motor, `pieza.json` lleva `"pagina": "video.html"` y esa página, con sus módulos, vive en la misma carpeta. Todas las órdenes funcionan igual. La página además:
- lee los datos de `?pieza=<ruta>` y, si falta, del `pieza.json` de al lado; las rutas de ese archivo se cuentan desde él;
- toma de `"variantes"` lo que cambia en cada letra (objeto `{ "B": {…} }`, con la A de base, o lista de nombres) y de `"formatos"` los que admite, si no son los cuatro;
- puede poner en cada escena `foto`: el segundo que sale en la hoja. Si falta, es a tres cuartos de la escena;
- importa del kit con rutas desde la raíz (`/kit/estudio/escena/color.js`), para no repetirlo;
- si dibuja en 3D sumando fotos, usa `escena/pasadas.js` para no tardar de más: `LEEME.md`, «Una página propia que no tarde».

**Para que salga en otro idioma**, lee sus datos y prepara sus letras con el kit, y no escribe ningún texto en el código:
```js
import { leePieza, letrasListas, letraPedida, voz } from '/kit/estudio/escena/datos.js';
const { P, ruta } = await leePieza();                    // pieza.json, ya en el idioma pedido; ruta() completa las de sus archivos
if (!await letraPedida('titulo', 'MiTitulo')) { /* carga tu letra con el nombre MiTitulo */ }   // «letras» de pieza.json
await letrasListas({ MiTitulo: { clase: 'sans', pesos: [{ peso: 700 }] } });   // después de cargarlas y antes de medir: pone la que supla lo que falte
voz('Entrar');                                           // un rótulo fijo del dibujo: se traduce como «del kit»
```
- `clase`: `sans`, `serif`, `display`, `manuscrita` o `mono`. Dice a qué se tiene que parecer la que supla.
- Renglones: `palabras(s)` da los trozos por donde se puede partir, y se unen sin agregar espacios. `letras(s)` da las letras completas, `cuenta(s)` las palabras de lectura y `EN.une` dice si las letras se enlazan y no se pueden separar (árabe, hindi).
- De derecha a izquierda: `rtl()`, `lado('izq')` y `espejo(ancho)(caja)`.
- `cabe(texto, { ancho, renglones, px })` anota el sitio de cada texto, para decírselo a quien traduce.
- Los campos que son texto se reconocen solos. Si alguno se escapa o sobra: `"traducir": { "si": ["pantallas.*.titulo"], "no": ["objeto.forma"] }` en `pieza.json`.
- `EN.original` es verdadero en el idioma de la pieza: ahí nada de esto cambia el dibujo.
- La página que no usa `leePieza` da error con `--idiomas`, en vez de salir en el idioma equivocado.

## Quién hace qué
| Carpeta | Contenido |
|---|---|
| `kit/estudio/estudio.mjs` | La única orden que se usa. Llama a lo demás |
| `kit/estudio/exporta/` | Servidor local, Chrome, codificación, varios a la vez, hojas y verificación |
| `kit/estudio/escena/` | Biblioteca que dibuja: tiempo, texto, luz, cámara, fondos, tarjetas, objetos, transiciones y estilos |
| `kit/estudio/plantillas/` | Piezas completas listas para cambiarles los datos |
| `kit/estudio/pruebas/` | Pruebas cortas que se corren con `node` |

## Las órdenes
```
node kit/estudio/estudio.mjs nueva     <carpeta> [--plantilla nombre]
node kit/estudio/estudio.mjs revisa    <carpeta>              # textos, tiempos, contraste y zona segura, sin exportar
node kit/estudio/estudio.mjs hoja      <carpeta>              # storyboard completo en una imagen
node kit/estudio/estudio.mjs variantes <carpeta> --estilos A,B,C
node kit/estudio/estudio.mjs borrador  <carpeta> [--tramo 3-8]
node kit/estudio/estudio.mjs final     <carpeta> [<carpeta2> …] [--formato 9x16,16x9] [--estilos A,B]
node kit/estudio/estudio.mjs idiomas   <carpeta> --a en,ru,zh   # saca los textos; después, --idiomas en,ru,zh en las demás
node kit/estudio/estudio.mjs mide                             # cuánto rinde este computador
```
Cada archivo de salida lleva número nuevo. Nunca se reemplaza ni se borra uno.
