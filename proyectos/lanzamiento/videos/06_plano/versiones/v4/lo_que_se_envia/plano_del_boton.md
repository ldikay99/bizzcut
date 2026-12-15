# El plano: cómo se dibuja un objeto con código, en 4 pasos

Así se hizo el botón del video (y toda la consola). No hay foto ni programa de diseño: son cuatro cuentas por cada punto de la imagen.

**1. Forma.** Una fórmula dice, para cada punto, si está dentro o fuera del contorno y a qué distancia del borde.
`forma = redondo(x, y, 310, 230, 92)` → ancho, alto y radio de las esquinas.

**2. Altura.** Con esa distancia se decide qué tan alto es cada punto: el borde sube en curva y el centro queda casi plano.
`alto = 40 * domo(forma) + letras`

**3. Luz.** Se pone una lámpara. Cada punto recibe más o menos luz según hacia dónde mira su superficie.
`luz = nx * lx + ny * ly + nz * lz`

**4. Material.** El color final es el color del material multiplicado por la luz, más el brillo.
`color = naranja * luz + brillo`

**Por qué sirve hacerlo así:** si mueves la lámpara, todas las sombras cambian juntas y siguen siendo coherentes. Si cambias una medida, el objeto entero se vuelve a calcular. Nada se retoca a mano.

**Para probarlo tú:** con este mensaje va `boton.html`. Ábrelo en el navegador, mueve el cursor (es la lámpara) y luego ábrelo con un editor de texto: los cuatro pasos están marcados. Cambia un número y recarga.

**Para pedírselo a una IA:** «Dibuja un botón en un canvas de HTML sin imágenes: forma con una función de distancia, un mapa de alturas, y la luz calculada por píxel con una lámpara que siga al cursor.»
