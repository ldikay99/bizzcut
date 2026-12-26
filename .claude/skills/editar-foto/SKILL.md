---
name: editar-foto
description: Edita una foto que ya existe, en el computador y sin servicios de pago. Quita o cambia el fondo, borra objetos, corrige luz y color, recorta o amplía a otro formato. Úsala cuando manden una foto y digan "quítale el fondo", "cámbiale el fondo", "ponla en la playa", "borra eso", "quita a esa gente de atrás", "se ve oscura", "mejórala", "hazla vertical", "PNG transparente" o "foto para el catálogo".
---

# Editar una foto

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Muestra de lo que sale: `kit/imagenes/referencia_fotos.jpg`. Todo con `.venv/bin/python kit/imagenes/foto.py` (sin argumentos explica cada opción). **La foto original no se toca:** siempre sale un archivo nuevo en `proyectos/<p>/salida/`.

## Qué orden usar
| Dice | Orden |
|---|---|
| «Quítale el fondo», «en PNG» | `recorta foto.jpg sale.png` |
| «Fondo blanco, para el catálogo» | `fondo … --con "#ffffff" --tam 1080x1080 --alto .75` |
| «Ponle un fondo bonito» | `fondo … --con "#e9c3b4,#d98f78"` con un color que salga del producto o la marca |
| «Ponla en la playa / en mi local» | `fondo … --con lugar.jpg --luz .6` |
| «Que se vea más ella y menos lo de atrás» | `fondo … --con blur` |
| «Borra ese cable / esa basura / ese señor de atrás» | `mira` para ver las coordenadas y luego `borra … --caja x,y,ancho,alto` |
| «Se ve oscura», «mejórala» | `ajusta … --auto`; si no basta, `--luz`, `--calor`, `--color` de a poco (0,1 a 0,3) |
| «La necesito vertical» | `formato … --tam 1080x1920 --foco x,y`; con `--ampliar` si recortar corta algo importante |

## Qué preguntar (solo si no lo dijo)
- **«Cámbiale el fondo»** a secas: «¿La quieres con un color liso o en un lugar? Si es para vender, yo la dejaría en este color». Una pregunta, con propuesta.
- **«Mejórala»:** no preguntes. Haz `--auto`, muéstrala junto a la original y que diga.
- **Foto chica o borrosa:** avisa antes de empezar y pide la original. Las que llegan por chat vienen comprimidas.

## Pasos
1. **Abre la foto y mírala:** tamaño, de dónde viene la luz, qué está cortado por el borde.
2. Haz el cambio. Lee los avisos: si dice que el recorte es dudoso, repite con `--fino` (mejor en pelo, plantas y cosas finas; pide unos 7 GB de memoria libre). Si se coló algo, sácalo con `--sin x,y,ancho,alto`.
3. **Amplía los bordes** al 200 %: pelo, dedos, asas, patas de muebles. Busca halos del fondo viejo, mordiscos y agujeros.
4. **Que pertenezca al lugar.** Se nota el montaje cuando falla una de estas: la **luz** viene de otro lado (busca otro fondo o usa el mismo volteado), la **altura de la cámara** es distinta, la **sombra** no toca, o el fondo está más nítido que el sujeto.
5. Enseña el antes y el después, y di qué cambiaste.

## Con personas
- Fondo, luz, color, recorte y objetos: sí. **No** se cambia la cara, el cuerpo, la edad ni la ropa de una persona real.
- No pongas a alguien real en un sitio o junto a gente donde no estuvo si alguien lo puede tomar por cierto.
- La gente de atrás se puede borrar. La persona que sale en primer plano necesita haber dado permiso.

## No se hace
- Quitar marcas de agua, firmas o el logo de otro: se pide la foto original o se usa una libre.
- Antes y después falsos, fotos de un producto «mejoradas» hasta que no es lo que llega, documentos o comprobantes.
- Inventar más de un tercio de la imagen: la herramienta se niega, porque se nota. Mejor cambiar el fondo o usar una composición de la skill `imagen`.

Si la pieza lleva texto encima, sigue con la skill `imagen`. Para recortes de papel o de una persona en video: `collage-fotos`.
