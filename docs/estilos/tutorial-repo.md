# Estilo tutorial-repo (tutorial de un repo o producto, 16:9)

Tutorial de PC para gente real. Se ve el producto instalándose, usándose y adaptándose a otro negocio pidiéndoselo a Claude Code. Todo pasa en una Mac real a pantalla completa y sigue la voz de quien narra frase por frase.

**Ejemplos aprobados:**
- `proyectos/tutorial-crm/` (v3: `salida/tutorial_crm.mp4` y `guion.md`, con lo que se ve en cada bloque de voz).
- Los 4 tutoriales de Whop: `proyectos/producto-*/salida/*_tutorial.mp4`. El brief completo está en `proyectos/BRIEF_TUTORIALES_PRODUCTOS.md`.

Las primeras versiones de CRM y ARM fueron rechazadas: «están súper súper mal».

## Arco
1. **GitHub:** Safari con el repo real. Abre en el README, nunca en la raíz (ahí se ven la fila del commit, la ✕ de CI y «hace X minutos»). Scroll lento, Code y copiar la URL. Nada de gancho, imagen borrosa ni mega zooms antes de GitHub.
2. **Terminal:** `git clone`, `cd`, `code .` y VS Code con el repo.
3. **Claude Code en la terminal de VS Code:** el pedido tal cual lo dice la voz. Lee el README, instala con los comandos reales, resuelve un error realista y termina con las URLs. Nunca se muestran secretos.
4. **El panel demo:** las pantallas que nombra la voz, en ese orden, con capturas reales.
5. **La adaptación, hecha de verdad,** que es el corazón del video:
   - Se hace en una copia local y cambia el producto de verdad: nombre, logo, paleta, tipografía, módulos renombrados u ocultos, catálogo con precios colombianos creíbles, y tono y reglas de la IA.
   - No basta con cambiar el nombre y un color.
   - La marca nueva tiene que verse profesional, al menos tan pulida como la original.
6. **La prueba:** el simulador responde con los datos reales adaptados.
7. **Cierre:** la última frase de la voz sobre el producto adaptado. Nunca la frase «Porque el futuro de los negocios no es tener más herramientas…».

## Reglas visuales
- **Pantalla:** 1920×1080, Mac real a pantalla completa, con cursor y clics.
- **Zooms:** suaves y moderados, con contexto. No se enmarcan pedacitos ni se cortan el menú o un título a medias.
- **Sin estilo del AI Challenge:** nada de fondo crema, tarjetas, píldoras ni láminas, nada que parezca formato celular.
- **Ritmo:** lento, que se entienda qué pasa, sin pausas congeladas de más de 3 s. Cada cambio cae en la palabra que lo dice.
- **Lecciones pagadas:**
  - el iPhone no tapa el menú;
  - el cursor hace clic en la fila que el diálogo luego muestra;
  - el CI en rojo se ignora y no se menciona.

## Audio y entrega
- **Voz:** la voz real de quien narra, intacta y continua.
- **Mezcla:** −14 LUFS, AAC a 192k.
- **Video:** H.264 nivel 4.0 BT.709 con `render.js --workers 1`.
- **Archivos:** `salida/<p>_tutorial.mp4`, más `tutorial_hoja_1fps.jpg` y `guion.md` con los tiempos, la voz y lo que se ve.
