---
name: video-producto
description: Crea un video 16:9 de 75 a 100 s que vende un producto de software mostrándolo funcionar de verdad (panel real junto a WhatsApp en un iPhone). Úsala cuando pidan "video del producto", "demo para vender", "video para Whop, la web o la landing" de un CRM, una app o una plataforma.
---

# Video de producto

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha: `docs/estilos/producto-promo.md`. Muestra más pulida: `proyectos/producto-constructora/` (su guion: `proyectos/producto-constructora/guion.md`). Otras: `proyectos/producto-abogados/`, `producto-ecommerce/` y `producto-estetica/`.

Para mostrar **una** función en pocos segundos y en vertical, usa `pieza-grafica` con el estilo `interfaz-ampliada`.

## Arco
Dolor del sector → qué es → el panel en un negocio real → 2 a 4 momentos donde un cliente escribe y el panel cambia → lo que la IA no hace → nombre y promesa. Sin precios.

## Reglas
- **Capturas reales del producto corriendo,** en una Mac a pantalla completa. Nunca cajas inventadas.
- Datos ficticios y creíbles; jamás de clientes reales.
- Los zooms no cortan palabras ni títulos. El teléfono no tapa el menú.
- El cursor hace clic justo en la fila que después se abre.
- Si se muestra GitHub, se abre en el README, nunca en la raíz.

## Pasos
1. Levanta el producto, confirma en vivo que funciona y captura las vistas.
2. `proyectos/<p>/guion.md` con una foto por frase.
3. Pregunta qué voz quiere (`docs/voz.md`). El video avanza mudo, con los tiempos del guion; luego se encaja la voz elegida palabra por palabra (`kit/herramientas/voz_real/LEEME.md`).
4. Render por la cola (`kit/herramientas/turno.sh video …`), unión a −14 LUFS (skill `sonido-y-voz`) y `revision-final`.
