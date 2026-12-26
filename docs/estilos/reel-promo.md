# Estilo reel-promo (reel promocional con una persona a cámara, 9:16)

Reel para IG y TikTok que vende algo nuestro, por ejemplo el editor BizzCut, con **quien presenta como protagonista**. Habla a cámara y los efectos pasan alrededor y detrás. Tiene que enganchar y vender, no explicar con calma.

- **Ejemplo:** `proyectos/editar-con-claude/`. La v3 (`salida/editar_con_claude.mp4`) le encantó a la persona que la pidió y es el nivel de calidad que hay que mantener. La v4 cambió el mensaje: «nuestro editor, manejado por Claude».
- **Nombre del editor:** en pantalla es **BizzCut**, nunca «Reel Studio». La v4 salió con «Reel Studio» y quedó por corregir.

## Referencia aprobada
@vibha.in.progress («así quiero, así me gustan»): texto detrás de la cabeza, tarjetas en órbita, checklist, sello, comentario de IG, contador. Su código y sus diseños tienen licencia no comercial, así que se hacen versiones propias. **Antes de construir, se le muestran referencias al usuario.**

## Reglas
- **reel-studio primero, nunca desde cero.** Los efectos tipo Vibha ya existen ahí: en este repo, las recetas están en `reel-studio/conocimiento/recipes/`; en el editor instalado (`../reel-studio`), `studio/templates/` y `python -m studio` con matting, depth, grade y sound. El usuario lo ha repetido «mil y una veces».
- **Quien presenta, en casi todo el reel,** con los efectos aplicados de verdad sobre sus tomas. Solo tomas en crudo: nada de borrar o tapar subtítulos quemados.
- **Ritmo:** un corte cada 0,5 a 1,2 s, tipografía promo grande y movimiento constante. Nada de media pantalla vacía.
- **La cara se respeta:**
  - nunca efectos, textos, widgets ni sellos sobre ella (se detecta su caja y se deja margen);
  - texto detrás de ella solo con matting limpio;
  - nunca un plano que termine o se congele con los ojos cerrados (se revisa con el detector de parpadeo).
- **Nada roto ni infantil.** Nada de líneas sueltas ni cuadros a medio armar. Tampoco personajes 2D ni caricaturas («hoooorrible», «parece editado por un niño»).
- **Cómo se pide:** con la **app de Claude** (réplica fiel), no con la terminal. No hace falta decir en qué idioma se le pidió.
- **Lo que no se ofrece:** ninguna herramienta de audio (limpiar audio, quitar ruido).
- **Sonido:** la voz se cuida siempre; efectos, solo si los piden. Van sutiles y por debajo de la voz, con la mezcla a −14 LUFS. Si falta un sonido, primero el banco propio (`kit/sonidos/`); generarlo con un servicio, gratis o de pago, lo decide la persona.
- **Cierre:** el CTA «COMENTA "PALABRA"», sin URL.
- **Antes de mostrarlo,** se revisa el storyboard con la pregunta «¿esto vende?».
