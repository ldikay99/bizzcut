# Letras

Cualquier letra libre por su nombre, o el archivo propio de un cliente.

- **Incluidas:** 217 familias en `familias/`, listas sin internet. Hay de todos los estilos (gruesas, condensadas, elegantes, manuscritas, retro, de píxeles, para código) y para 26 alfabetos.
- **Las demás:** todo el catálogo de Google Fonts, más de 2.000 familias. Se traen solas la primera vez que se usan y quedan en `bajadas/`, que no va al repo.
- **De un cliente:** se escribe la ruta de su archivo (ttf, otf, woff o woff2). No se copia ni se sube: la licencia es de quien la compró. Helvetica, Gotham o Proxima Nova son de pago y no se pueden incluir.

```
node kit/letras/letras.mjs buscar manuscrita cirilico     por estilo, alfabeto, nombre, «variable», «cursiva» o «incluida»
node kit/letras/letras.mjs traer "Bagel Fat One"          la deja lista y dice dónde quedó
node kit/letras/letras.mjs falta "Anton" "Привет"         qué caracteres no trae
node kit/letras/letras.mjs todas                          baja el catálogo completo, para trabajar sin internet
```
Estilos: `sans`, `serif`, `display`, `manuscrita`, `mono`. Alfabetos: `cirilico`, `griego`, `vietnamita`, `chino`, `chino-tradicional`, `japones`, `coreano`, `arabe`, `hebreo`, `hindi`, `tailandes` y otros; la lista está en `indice.json`, con la letra que se usa en cada uno cuando la del diseño no lo trae.

Cada familia lleva su licencia al lado (OFL, Apache o UFL). Todas permiten usarlas en trabajos que se venden; lo que no se puede es vender la letra sola. Los archivos van tal como los publican sus autores.

`hacer_indice.py` rehace el índice y las incluidas cuando el catálogo cambie.
