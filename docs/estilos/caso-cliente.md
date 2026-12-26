# Estilo caso-cliente (violeta)

**Referencia:** el reel "Fede" (9:16, 81 s): un caso de cliente en un consultorio odontológico, con la presentadora y Fede. El video original no está en el repo; sus fotogramas sí, en `referencia/img/`.

**Objetivo:** replicar el sistema visual y **mejorarlo**, sobre todo los ejemplos gráficos.

**También está en reel-studio** como estilo `st_caso-cliente-violeta` (11 reglas): `reel-studio/st_caso-cliente-violeta.json`, se importa con `reel-studio/importar_estilo.sh` y se aplica con `apply_style` (ver `docs/05-motor.md`).

**Cómo se midió:**
- análisis de referencia de reel-studio: `referencia/analisis_reel_studio.json`;
- `juez-reels` (github.com/Bizzgrowth/juez-reels): `referencia/mediciones_juez.md`;
- fotogramas a resolución completa, en `referencia/img/`.

Los colores salen de píxeles del video. Las tipografías se identificaron comparándolas lado a lado (`referencia/img/comparacion_fuentes.png`).

---

## 1. Estructura (bloques)

| Tiempo | Qué se ve | Qué se oye | Función |
|---|---|---|---|
| 0,0–4,8 | La presentadora en vlog, cámara en mano y punch-in a los 3,2 s. Insignias: 🦷 y el mapa de Colombia | "Acompáñame a automatizar un consultorio de uno de los mejores odontólogos del país" | Gancho |
| 4,8–16,0 | Entra con un flash de 0,17 s. Plano a dos: la presentadora entrevista a Fede en el sillón. Insignias: WhatsApp "+99" y un robot con "?" | Fede: el tiempo se le va en WhatsApp y en agendar | Problema |
| 16,0–24,0 | B-roll: celular con WhatsApp real | Voz en off: "convierte cada mensaje en un paciente agendado" | Promesa |
| 24,0–37,1 | **Gráficos 1:** mancha negra que barre, íconos de Instagram y WhatsApp "+99", ventana de vidrio, robot en anillos | "Todo lo que vivía disperso… en un solo lugar… agente omnicanal" | Cómo funciona |
| 37,1–41,2 | B-roll: iPad con el dashboard | "cuánto está convirtiendo" | Prueba |
| 41,5–43,2 | La presentadora recortada sobre violeta con una tarjeta flotante (el anuncio) | "¿Alguien dejó sus datos en un anuncio?" | Ejemplo |
| 43,4–54,0 | **Gráficos 2:** tarjeta de vidrio con robot y onda de voz. Suena la voz del agente | "un agente de voz lo llamará…" + muestra de la voz del agente | Ejemplo |
| 54,2–62,6 | Plano a dos, de pie, con la laptop | Voz en off: seguimiento, cumpleaños, limpieza | Más funciones |
| 62,6–67,0 | B-roll: laptop con Claude Code | "para recordarle su limpieza dental" | Prueba |
| 67,2–76,0 | **Gráficos 3:** clínica en 3D emoji con pacientes que se pierden; usuario + en anillos | "deja de perder pacientes… atención de principio a fin" | Resultado |
| 76,1–81,2 | Plano a dos | "¿Qué te parece el sistema?", Fede: "Excelente, demasiado práctico" | Cierre |

**Ritmo medido:**
- 7,4 cortes por minuto, con plano medio de 7,4 s.
- Transiciones: 40 % flash de 0,17 s, 40 % corte y 20 % zoom.
- Punch-in al empezar una frase, unos 1,5 por minuto.
- Habla: 191 palabras por minuto, pausas de 0,26 s (máximo 0,4 s).
- 134 cambios de texto por minuto: el texto se mueve todo el tiempo.

---

## 2. Tokens de diseño

**Subtítulos (la firma del estilo):**

| Nivel | Tipografía | Tamaño (sobre 1080 de ancho) | Color | Detalle |
|---|---|---|---|---|
| Relleno ("Acompañarme a") | Inter 700 (o SF Pro Bold) | ~52 px | #FFFFFF | halo suave: sombra 0 2 6 rgba(40,0,60,.45) |
| **Clave** ("automatizar") | **Tinos / Times 700** | ~96 px | degradado vertical #E27CFF → #B23EE8 (mediana medida **#D05AF7**) | sombra 0 3 2 rgba(60,0,90,.6) + brillo violeta; pisa ~25 % la línea de arriba |
| Remate ("del país") | Inter 700 | ~40 px | #FFFFFF al 85 % | debajo de la clave |
| Clave del invitado | Inter 700 en la primera línea | ~52 px | **#AAE330** (verde lima medido) | cuando habla Fede |

- **Posición:** sobre la cámara, centro en y ≈ 0,73 del alto. En los gráficos van arriba, entre y 0,10 y 0,22.
- **Ritmo:** de 1 a 4 palabras por bloque. Las que todavía no se dicen se ven tenues, al 35 %.
- **Entrada:** pop con desenfoque. La clave crece de 80 a 100 % en unos 6 cuadros.

**Paleta:**
- Fondo de los gráficos: degradado **#8E3DE2** (arriba) → **#A974EC** (centro) → **#AC81E6** (abajo).
- Variante con más contraste: #9B63DE → #7A4CB4.
- Curva de luz: blanco con desenfoque grande.
- Mancha de barrido: #000 con bordes orgánicos.
- Acento principal **#A460E1**; acento secundario #DF90D0. Son los dominantes del video.

**Insignia de vidrio:**
- Cuadro redondeado (radio ~22 %) en violeta translúcido (#B98CF0 al 55 %), con borde de 2 px #E6CCFF y brillo exterior violeta.
- Dentro va un ícono blanco o un emoji. En los íconos de apps, burbuja roja "+99".
- Tamaño: ~110 px sobre cámara y ~140 px en los gráficos.

**Cámara y transiciones:** vlog en mano, punch-in con desenfoque de movimiento, flash blanco de 5 cuadros y whips en las entradas al B-roll.

**Sonido:**
- No hay ninguna pausa en silencio (−30 dB): hay una cama de ambiente o música baja.
- Más graves en los gráficos (−22 dB contra −31 dB sobre cámara).
- Un golpe a los 41,2 s, en la transición al recorte de la presentadora.

---

## 3. Qué mejorar (lo que no hay que copiar)

**Gráficos (lo más flojo del video):**
1. **Textos encimados.** En 27–31 s "Ahora" queda debajo de "las citas viven". En 44 s, "un agente / de voz / lo llamará" son tres líneas pisadas. → En los gráficos, una sola franja de subtítulos reservada y nunca dos bloques a la vez.
2. **Tomas quietas y largas.** La tarjeta del robot dura 43,4–54 s (~10 s) y solo cambia la onda. El robot en anillos dura 32–37 s. → Máximo 2,5 s sin un cambio visible: aparece un dato, avanza una animación o cambia la cámara.
3. **Íconos genéricos y mezclados.** Hay un robot plano negro, otro de vidrio, el edificio en 3D emoji de Apple y los logos planos de las apps. → Un solo sistema de íconos, por ejemplo 3D emoji volumétrico (reel-studio tiene biblioteca `volume`) más vidrio para las apps.
4. **Ejemplos abstractos en lugar de concretos.** La "ventana con apps" está vacía y el "agente de voz" es solo una onda. → Mostrar **el caso real, recreado con datos**:
   - **"todo en un solo lugar":** una bandeja unificada que se llena con mensajes reales ("Hola, ¿tienen cita el jueves?" de Instagram y WhatsApp) y se convierten en filas de pacientes.
   - **"agente de voz":** pantalla de llamada entrante ("Clínica Fede · llamando") con la transcripción en vivo de lo que dice el agente, y al final un turno que se agenda en el calendario.
   - **"seguimiento":** línea de tiempo del paciente: cita → mensaje a la semana → cumpleaños con descuento → recordatorio a los 6 meses.
   - **"dashboard":** un contador que sube (leads → citas → % de conversión) en lugar del iPad borroso.

   Las escenas de `proyectos/fede/` ya resuelven la bandeja, la llamada del agente y el recorrido del paciente.
5. **El barrido negro** de la transición parece un borde de máscara sin terminar. → Barrido con forma violeta oscuro (#2A0E4A), suave, o reemplazarla por la curva de luz.

**Lo demás:**
6. **Audio saturado.** El pico verdadero llega a +1,6 dBFS. → Limitador a −1 dBTP y máster a −14 / −15 LUFS.
7. **Gancho.** "Acompáñame a…" no plantea tensión. → Abrir con el resultado o el dolor ("Este odontólogo perdía pacientes por no contestar WhatsApp") y mostrar algo concreto en el primer segundo.
8. **Llamada a la acción.** No hay ninguna. → Cerrar con una, hablada y en pantalla.
9. **Densidad de texto.** 134 cambios por minuto cansan. → En los gráficos, que el subtítulo acompañe pero que el dato visual sea el protagonista.

---

## 4. Lo que el kit ya resolvió de esa lista

| Mejora | Dónde está |
|---|---|
| Subtítulos de 3 niveles calibrados contra el original | `kit/estilos/caso-cliente/` (`CC.subtitulos`) |
| Insignias de vidrio con íconos reales (diente, Colombia con su silueta real, WhatsApp +99, robot, torta) | `CC.insignia` |
| Bandeja unificada con el agente trabajando (chat que se abre, respuestas, citas agendadas) | `proyectos/fede/escena_bandeja.html` |
| Llamada del agente de voz con transcripción en vivo y cita agendada | `proyectos/fede/escena_voz.html` |
| Sin agente vs. con agente + recorrido del paciente | `proyectos/fede/escena_resultado.html` |
| Audio a −14 LUFS con techo de −1,5 dBTP | `kit/herramientas/armar.py` |
| Una sola franja de subtítulos en los gráficos, nunca dos textos encimados | modo `tenue`, `y: 0.15` |

Pendiente (ideas, no hechas): contador del dashboard (leads → citas → %), gancho con el resultado primero, llamada a la acción al cierre.
