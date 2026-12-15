# Lo que aprendimos

Cada línea de aquí costó una ronda de correcciones. Vale para cualquier pieza y para cualquier IA.

## Qué hace que algo se vea de otro nivel
- **El material convence por cómo responde a la luz.** La primera fruta tenía textura perfecta y parecía cuero. Al volverla translúcida y mojada, cobró vida.
- **Una sola cámara y una sola luz.** Un objeto en otra perspectiva delata el montaje, aunque esté bien hecho.
- **El texto es parte de la escena.** La palabra FRÍO es de nieve. La instrucción está escrita a mano en un papel. Letra de computador encima de una escena realista lo arruina todo.
- **Dos sombras por objeto:** una corta y oscura donde toca, otra larga y suave, teñida de su color.
- **Un detalle vivo y pequeño:** huellas de pájaro, una gota que se suelta, una mariquita.
- **Ampliar siempre.** Los defectos no se ven en la vista completa.

## Qué hace que un video no aburra
- **La cámara viaja.** Texto y objeto quietos en el centro se sienten como una diapositiva.
- **Las cosas pesan:** anticipan, caen, golpean y se asientan.
- **Cada cambio cae en la palabra o en el golpe que lo pide.**
- **Una idea a la vez,** y un solo efecto protagonista.
- **La persona manda.** Nada sobre su cara; los efectos pasan alrededor.
- **Lo real gana.** Pantallas reales, productos funcionando, adaptaciones hechas de verdad.

## Qué vende
- Empieza por un dolor que la persona reconoce, no por el nombre del producto.
- El beneficio en grande; la función, en chico.
- «Comenta PALABRA» sin la dirección en pantalla.
- El producto completo acompaña al video. Vender un video sin material no sirve.

## Lo que se rechazó, para no repetirlo
| Qué | Por qué | Qué funcionó |
|---|---|---|
| Subtítulos genéricos, píldoras y tarjetas bajo el logo | Texto de relleno | Piezas que muestran algo: una nota, una onda, un celular |
| Consola muy inclinada | No compartía cámara con el resto | Todo visto desde el mismo ángulo |
| Splash de pintura | Se veía falso | Nieve, hielo, fuego y fruta calculados punto por punto |
| Caricaturas y personajes 2D en un reel | Infantil | Efectos sobre la persona real |
| Terminal para mostrar cómo se pide | Frío y técnico | La app de Claude |
| Láminas de clase en un tutorial | Parecía de celular | Mac real a pantalla completa |
| Abrir con un zoom gigante o imagen borrosa | Confunde | Empezar en el README |
| Cambiar solo el nombre y un color | No es adaptar | Marca, módulos, catálogo y tono nuevos |
| Guion de 27 minutos | Imposible de editar | 6 a 8 minutos, un gancho, una demo, un reto |
| Voz clonada plana | Suena a robot | Sin voz, o la voz real encajada palabra por palabra |
| Música por defecto | Le quita decisión a quien edita | Solo efectos, más la versión muda |
| Varias versiones con el mismo encargo | Salen iguales | Libertad creativa; fijar solo objetivo y límites |

## Cómo trabajar con quien pide
- Decide la ejecución y avanza. Pregunta solo lo que es decisión suya.
- Muestra resultados pronto y di la verdad de lo que falta.
- Entrega sin pendientes. Un defecto que viste y no arreglaste es peor que uno que no viste.
- No adivines tiempos, cifras ni estados: mídelos o dilo.
- Comprueba en vivo si algo funciona. Los documentos viejos no bastan.

## Cuidados técnicos
- **Video:** H.264 nivel 4.0, yuv420p, BT.709 completo. Con otros niveles, algunas gráficas se cuelgan al reproducir.
- **Un solo proceso de render** (`--workers 1`). Con varios aparecen mosaicos corridos.
- **Canvas animado a mano** (`cuadro(t)`): nada de azar por fotograma ni de temporizadores.
- **Mezclas de color:** naranja con `screen` sobre azul sale rosado; amarillo a medias sobre negro sale verde.
- **No se borra nada:** a una papelera. Las entregas no se sobrescriben.
