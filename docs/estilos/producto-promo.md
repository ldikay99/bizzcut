# Estilo producto-promo (video de producto, 16:9, corto)

Video de **75 a 100 s** que vende un producto de software como producto: qué es, para quién, qué problema resuelve y cómo se usa en el día a día, todo funcionando de verdad. Es una promo: cada bloque plantea algo del negocio y lo resuelve en pocas palabras, y no se queda explicando.

Aprobado en diciembre de 2026 con los 4 productos de Bizzgrowth para Whop (ecommerce, estética, constructora, abogados). Los ejemplos completos están en `proyectos/producto-*/`, y la referencia más pulida es `producto-constructora/`.

## Arco (6 a 8 bloques, de 1 o 2 frases cada uno)
1. **Gancho con el dolor del sector**, en segunda persona: «Si tienes una constructora, esto te pasa: …». Termina con «Bizzgrowth X es …», una frase que dice qué es.
2. **El panel:** «Así funciona en <negocio de ejemplo>». El nombre del negocio sale de los datos demo del repo.
3. **De 2 a 4 momentos clave del uso real.** Un cliente escribe por WhatsApp (iPhone junto al panel), el agente responde y el resultado aparece en el CRM en el mismo momento: cita, pedido, pago, etapa.
4. **Lo que la IA no hace,** si aplica: pasa los temas médicos o legales a una persona. Da confianza.
5. **Cierre:** el nombre del producto y su promesa en una línea. Nada de precio, curso, Whop ni «inscríbete».

El texto se escribe en español real, con los términos que se dicen en inglés en inglés (dashboard, lead, pipeline). Cada frase cae sobre lo que se ve en ese momento.

## Lo visual
- **Pantalla:** Mac real a pantalla completa en Safari, con capturas reales del producto corriendo. Nunca cajas HTML genéricas.
- **Apertura y cierre en el README del repo:** título y lema resaltados, scroll lento hasta la tabla «Qué resuelve» y un zoom suave al final. **Nunca la raíz del repo**: allí se ven la fila del commit, la ✕ roja de CI, «hace X minutos» y la cabecera de GitHub sin sesión.
- **Zooms:** el borde izquierdo cae justo en el borde del menú lateral, o el zoom se reduce hasta que quepan el menú y el título. Arriba y abajo cortan en blanco. Nunca una palabra ni un título a medias. Si una vista no cabe, va sin zoom y se resalta lo importante.
- **iPhone con WhatsApp:** tapa justo el menú lateral, sin asomar texto. Los chats usan los textos del propio repo (respuestas fijas, precios, horarios libres reales de la API).
- **Datos:** ficticios y creíbles, y si el repo trae datos demo se usan esos. El repo **no se modifica**. Solo se llenan las vistas que vienen vacías.
- **Sin estilo del AI Challenge:** nada de paleta crema, tarjetas ni pills.

## Producción
1. **Guion y storyboard:** el agente arma `guion.md` y el storyboard (una foto por frase). El coordinador los revisa con las reglas de arriba y los aprueba.
2. **Render mudo con voz guía:** el video se renderiza **mudo**, con los tiempos del guion o de una voz guía. Qué voz se usa, gratis o de pago, lo elige la persona que pidió el video (`docs/voz.md`); la guía no se entrega. Lleva 0,3 s de aire al inicio de cada bloque. Las escenas animan sobre las palabras (`w("palabra")` en `video/tiempos.json`).
3. **Guiones al usuario:** se le pasan por bloques, un párrafo por bloque, con nombre `<producto>_NN`. El usuario genera la voz real en `~/Música/<producto>/NN.mp3`.
4. **Encajar la voz real:** con `kit/herramientas/voz_real/`, ver su `LEEME.md`. Se transcribe, las animaciones se amarran a las palabras reales, se vuelven a renderizar solo las escenas que cambiaron y se une todo a −14 LUFS. La voz real suele ir entre un 10 y un 20 % más rápida que la guía, y el video se acorta.
5. **Revisión antes de entregar:** hoja a 1 fps, fotogramas a resolución completa en las transiciones y en los clics, y que el cursor haga clic en la fila que muestra el diálogo.
6. **Entrega:** `salida/<producto>.mp4` (H.264 nivel 4.0, BT.709, AAC), `hoja_1fps.jpg` y `miniatura_<producto>.png`. La versión muda queda en `respaldo_guia/`.

**Máquina (RX 560):**
- `render.js --workers 1` bajo el lock de render. Ya reutiliza solo los fotogramas quietos: misma imagen, de 2 a 4 veces más rápido en las escenas de chat.
- Un solo stack de docker a la vez bajo el lock de la app, y `docker compose down` al terminar.
- Los procesos pesados van con `nice -n 15 ionice -c3`.
