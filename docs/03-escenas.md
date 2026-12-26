# Escenas de gráficos

Son las partes violetas del reel. Cada una tapa la imagen durante un tramo mientras la voz sigue, y explica con **el caso concreto** lo que se está diciendo.

## Qué hace buena a una escena

1. **Muestra, no simboliza.** En vez de "un robot en anillos", va Laura escribiendo "¿Tienen cita el jueves?" y el agente respondiendo y agendando. Se usan nombres, mensajes, horas y canales del caso real. **Nunca se inventan los datos del cliente:** si faltan, se le preguntan a la persona que pidió el video.
2. **El agente es el protagonista.** Se le ve trabajar, con estado (en línea → leyendo… → escribiendo… → ✓ cita agendada), y llegando a cada canal.
3. **Nunca más de 2,5 s sin un cambio visible.** Algo entra, avanza, se llena o cambia de estado. El fondo también se mueve: la luz gira despacio. La frase que se está leyendo, no (`docs/criterio.md`, sección 2).
4. **Cada cosa entra cuando se nombra.** Los tiempos salen de `palabras.json`.
5. **Una sola franja de subtítulos**, arriba (`y: 0.15`, `modo: "tenue"`). Nunca dos textos encimados.
6. **Sin brillos gratuitos.** Nada de filas que se "iluminan", destellos en paneles o fondos verdes de éxito: se ve barato. El éxito se marca con un chip ("✓ Cita agendada"). Dónde sí va un glow: `docs/criterio.md`, sección 4.
7. **Un solo sistema de íconos:** los de `CC.ICONOS`, los logos de las apps y emoji. No se mezclan estilos.

## Las escenas del ejemplo (`proyectos/fede/`)

| Archivo | Tramo del reel | Qué cuenta | Técnicas que vale la pena copiar |
|---|---|---|---|
| `escena_bandeja.html` | 24,0–37,1 (13,1 s) | Mensajes sueltos de Instagram, WhatsApp, formulario y agenda de papel → vuelan a **una bandeja** → aparece el agente con sus canales → la fila de Laura **se abre en su chat**, el agente escribe y agenda → el chat se cierra y el agente responde a los demás. Contador de citas | Fila que se abre en tarjeta (FLIP), escritura letra por letra sin saltos, estados con `tl.set`, contador |
| `escena_voz.html` | 43,4–54,0 (10,6 s) | Llega un lead del anuncio ("hace 12 s") → el agente **llama** → transcripción en vivo sincronizada con la voz real del agente → "¡Sí, perfecto!" → cita en el calendario, "atendido en 12 s" | Teléfono, cronómetro con `tl.set(innerText)`, onda de voz, transcripción palabra por palabra |
| `escena_resultado.html` | 67,2–76,0 (8,8 s) | Columnas "Sin agente" y "Con agente": los pacientes se pierden o se responden en 10 s → **recorrido del paciente** en 7 pasos que se encienden con cada palabra | Comparación lado a lado, línea que se llena, lista de pasos |

Para reusar una, se copia al reel nuevo y se cambian:
- `o`, el segundo del reel donde empieza;
- los datos del caso;
- los tiempos de cada cosa;
- `data-duration`.

## Estructura de una escena

```html
<link rel="stylesheet" href="../../kit/estilos/caso-cliente/caso.css">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<script src="../../kit/estilos/caso-cliente/caso.js"></script>

<div id="raiz" data-composition-id="escena-x" data-width="1080" data-height="1920" data-duration="10.6">
  <div class="cc-escena"></div>                         <!-- fondo violeta -->
  <div class="cc-luz" id="luz" style="left:380px;top:-300px"></div>   <!-- curva de luz -->
  ...
</div>
<script>
const INICIO = 43.4, T = (t) => t - INICIO;            // tiempos del reel → tiempos de la escena
document.fonts.load('700 58px "Inter CC"').then(() => document.fonts.load('700 100px "Tinos CC"')).then(() => {
  const tl = gsap.timeline({ paused: true });
  // ... animación ...
  window.__timelines = window.__timelines || {};
  window.__timelines["escena-x"] = tl;               // mismo id que data-composition-id
});
</script>
```

Contrato con el renderizador:
- `#raiz` lleva `data-composition-id`, `data-width="1080"`, `data-height="1920"` y `data-duration` en segundos;
- la línea de tiempo se crea **pausada** y se registra en `window.__timelines[id]`;
- se crea después de cargar las fuentes;
- las rutas son relativas al HTML (`../../kit/...`).

Clases del estilo:
- `.cc-escena`: fondo;
- `.cc-luz`: aro de luz desenfocado;
- `.cc-vidrio`: panel de vidrio;
- `.cc-ins`: insignia.

Colores, en variables CSS: `--cc-fondo-1/2/3`, `--cc-acento`, `--cc-lima` y `--cc-tinta`, que es el violeta casi negro para texto sobre blanco.

## Reglas técnicas (si no se cumplen, el video sale mal)

- **Nada de `tl.call()` ni `onUpdate`.** El renderizador salta fotograma por fotograma con `seek` y esos eventos no se disparan. Así se hacen los cambios de estado:
  - texto que cambia → `tl.set(el, { innerText: "nuevo" }, t)`;
  - mostrar u ocultar → `tl.set(el, { autoAlpha: 1 }, t)`;
  - contador → un `tl.set` por cada número.
- **Todo lo que se anima, en la línea de tiempo.** Nada de `setTimeout`, `requestAnimationFrame` propios ni animaciones CSS (`@keyframes`, `transition`): no se pueden "saltar" y salen congeladas o al azar.
- **Nada aleatorio.** Sin `Math.random()`: si hace falta variación, va escrita a mano.
- **Recursos locales o del CDN de GSAP.** Las imágenes van dentro de la carpeta del reel. Nada que dependa de internet salvo GSAP.

## Reglas contra el desborde (aprendidas a la fuerza)

- **Chats y listas:** el texto variable va en contenedores con `display: flex` o en flujo normal, **nunca con posiciones absolutas fijas**. Las burbujas se apilan solas.
- **Tarjetas con `overflow: hidden`:** la altura tiene que alcanzar para el contenido más largo.
- **Etiquetas que cambian de texto** ("leyendo…", "✓ cita agendada"): van con el ancho del texto más largo, fijo desde el inicio.
- **Filas con chip a la derecha:** reservan su espacio con `padding-right`, y el texto lleva `white-space: nowrap` y `text-overflow: ellipsis`.
- **Escritura letra por letra:** el texto completo se pone desde el inicio, invisible, y se van mostrando las letras. Así la burbuja ya tiene su tamaño final y no salta.
- **La zona de abajo del celular** (la interfaz de Reels: descripción, botones) queda libre de información importante. Nada clave por debajo de `y ≈ 0.82` ni pegado al borde derecho.
- **Se revisa a resolución completa** en los instantes de cambio y en el último fotograma (ver [04-revision.md](04-revision.md)).

## Recursos para gráficos más ricos

- **[diagram-design](https://github.com/cathrynlavery/diagram-design):** 44 tipos de diagrama en HTML+SVG, cada uno en un solo archivo, con animación opcional. Sirve para explicar una arquitectura, un flujo o un proceso; se adapta a la paleta y se monta en una escena.
- **[anatomy](https://github.com/wheresryan22/anatomy):** "máquinas" isométricas que explican una idea pieza por pieza. Es más trabajo, pero luce mucho para un "cómo funciona".
- **[awesome-opus5-5-videos](https://github.com/yihui-dev/awesome-opus5-5-videos):** catálogo de 513 prompts de video hechos con Claude (motion, explainer, 3D), con etiquetas de técnica. Sirve para buscar ideas de animación, como tipografía cinética, morphing de interfaces o teléfonos con UI.

Las ideas se toman de ahí, pero la escena se construye con las reglas de esta guía: línea de tiempo pausada, sin desbordes y con datos reales.
