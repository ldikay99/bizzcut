# Banco de fotos

Fotos libres, ya miradas una por una y ordenadas por tema, para no salir a buscar. Todas son CC0 1.0 o de dominio público: se pueden usar en anuncios, recortar y redistribuir sin pedir permiso ni dar crédito. La muestra de cada tema está en `referencia.jpg`.

```bash
node kit/fotos/fotos.mjs busca "café de noche" --vertical --n 8   # rutas y hoja de contacto
node kit/fotos/fotos.mjs busca "vela" "bombillo" "mapa antiguo" --n 5   # una fila por consulta
node kit/fotos/fotos.mjs trae imprenta-grabado videos/mi-pieza/fotos    # copia y anota el crédito
node kit/fotos/fotos.mjs consigue "colibrí" --n 12                # si el banco no lo tiene
node kit/fotos/fotos.mjs temas
```

- **Filtros de `busca`:** `--vertical`, `--horizontal`, `--tema`, `--epoca antiguo|moderno`, `--color`, `--json`. Entiende tildes, plurales y sinónimos. `●` responde a todo lo pedido; `○`, a una parte.
- **Guion con varios temas:** pasa todas las consultas en una sola orden y elige sobre la hoja. Para ir de lo viejo a lo nuevo, repite la consulta con `--epoca`.
- **`trae`** deja la foto en la carpeta y su línea en `CREDITOS.md`.
- **`consigue`** busca en WordPress Photo Directory, Wikimedia Commons y, si es de espacio, NASA. Abre la ficha de cada una y solo baja CC0 o dominio público, a `bajadas/` (no se sube al repo). Míralas antes de usar. Si no hay buenos resultados, prueba con `--en "words in english"`.

## Qué trae cada ficha de `indice.json`

`descripcion` y `claves` en español e inglés, `epoca`, `orientacion`, `color`, `espacio_texto` (zona tranquila para letras), `recorte_vertical` (si aguanta 9:16) y `punto` (centro de interés en %, sirve como `object-position`), `autor`, `fuente`, `ficha`, `licencia` y `comprobada`.

## Para agregar una foto

1. Solo CC0 1.0 o dominio público, visto en su ficha. Nada de Unsplash, Pexels, Pixabay ni Mixkit, ni licencias con atribución.
2. Sin caras reconocibles, menores, marcas, matrículas, armas ni desnudos. Las obras de arte con personas sí.
3. Lado mayor de unos 2200 px, JPEG, en `banco/<tema>/`, y su ficha completa en `indice.json`.

La licencia libera la foto, no lo que aparezca en ella: si se ve un edificio famoso o un objeto de diseño, no lo presentes como aval de una marca.
