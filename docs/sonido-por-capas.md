# Sonido: uno por acción

> **Aprobado el 26-dic-2026** en un video de 21 s con voz: 25 sonidos hechos con grabaciones reales. Reemplaza al método de capas densas, que se rechazó.

Sirve para videos sin voz en los que caen, chocan o se arman cosas. En `cine-producto` viene automático.

## Lo que ya se rechazó
| Qué se hizo | Qué dijeron |
|---|---|
| Pocos sonidos, y flojos | «Faltaron muchos sonidos» |
| Fondos de aire, viento y neón, y whooshes encadenados | Suena «como estática» |
| Tres capas por golpe, rebotes, roces y un toque por palabra: 275 sonidos en 24,6 s | «Tiene demasiados sonidos y ninguno encaja» |
| Golpes y transformaciones con síntesis afinada (FM, campanas, acordes, brillos) | «Puros platillos», «suena a esos videos baratos, nada moderno» |

«Faltan sonidos» no se arregla añadiendo muchos. Se arregla buscando **qué acción se está mirando y no suena**.

## Las reglas
1. **Un sonido por acción que el ojo mira.** Máximo 3 en un segundo; unos 25 a 35 en un video de 25 segundos, o menos si pasa poco. Lo que rebota, tiembla o se mueve al fondo no suena.
2. **Suena el objeto que se ve.** Una sola grabación buena de esa cosa y, como mucho, un grave de apoyo que le dé peso. Si hay que mezclar tres para que se parezca, la grabación no es la correcta.
3. **Objetos iguales, misma familia.** Cuatro bloques de vidrio suenan a cuatro bloques de vidrio: cambia la toma, no el material.
4. **Las palabras no llevan percusión propia.** Entran con el objeto al que nombran, y ya suena él.
5. **Calma en la llamada a la acción.** Desde que aparece, nada nuevo: se está leyendo.
6. **El ataque cae en el fotograma del contacto.** Más de 33 ms de diferencia ya se nota.
7. **Entre golpes, silencio.** Sin fondos, sin aire y sin siseo.
8. **Grabaciones, no osciladores.** El cuerpo de cada efecto sale de una grabación real: maleta, encendedor, papel, puerta de auto, teclado, aire a presión. Nada con tonos fijos de más de 150 ms: eso es lo que suena a campana o platillo. Se ve en el espectrograma como líneas horizontales.
9. **Un morph acompaña a una figura que se convierte en otra:** un gesto continuo y elástico, de 200 a 600 ms, que sigue la curva del movimiento y se asienta al llegar. Se hace estirando y filtrando grabaciones de goma, agua, tubo o tela. Si nada se transforma en pantalla, no va.

## Cómo se hace
1. **Mira el video sin sonido** y anota solo lo que tus ojos siguieron. Esa es la lista; no la de todo lo que se mueve.

   | Segundo | Qué miro | De qué es | Fuerza |
   |---|---|---|---|
   | 0,27 | cae el primer bloque | vidrio sobre madera | fuerte |
   | 5,55 | se apaga la lámpara | interruptor | media |
   | 8,51 | entra la cita nueva | ficha que se apoya | suave |

2. **Elige una grabación por fila** y óyela sola, sin el video. ¿Dirías qué objeto es? Si no, busca otra.
3. **Colócala** en el fotograma del contacto. Más peso, más grave y un poco más fuerte.
4. **Quita uno.** Apaga cada sonido por turnos: si el video no pierde nada, sobraba.
5. **Que lo oiga una persona antes de aprobar**, con audífonos y en el celular, y que responda fila por fila: ¿encaja con lo que se ve?

## Lo que se mide y lo que no
| Qué | Meta |
|---|---|
| Sonidos en un segundo | 3 o menos |
| Desfase de los golpes | 33 ms o menos |
| Pico real | Entre −3 y −1 dBTP: los golpes usan todo el nivel que hay |
| Volumen | Entre −24 y −14 LUFS. Con golpes cortos y silencio de verdad el número baja solo: no se aplastan para subirlo. Si suena bajo se decide oyéndolo en el celular |
| Piso de 4 a 16 kHz entre golpes | −62 dB o menos. Una mezcla sin siseo dio −73; la rechazada por estática, −41 |

**Ninguna de estas medidas dice si un sonido encaja.** La mezcla de 275 sonidos podía cumplir la sincronía y el nivel y aun así estaba mal. Una IA que no puede oír lo tiene que decir al entregar y pedir que alguien lo oiga.

El siseo se mide en cualquier video o audio:
```bash
node kit/estilos/cine-producto/cine.mjs siseo <video o audio>
```

## Con el kit
- `node kit/estilos/cine-producto/cine.mjs sonido proyectos/<p>` hace la mezcla, la mide y deja una lista `.md` con una columna «¿Encaja?» para quien la oiga.
- Con `--video borrador_2` se la pone a un video ya hecho, sin repetir la imagen, y guarda una versión nueva.
- Qué suena con cada material: `kit/estilos/cine-producto/sonido/recetas.json`. No admite más de una grabación y un grave por suceso.
- En `pieza.json`: `sonido.quita` apaga un tipo de suceso, `sonido.sube` cambia su nivel y `sonidos` en una toma añade uno a mano.
- Con voz, o en otros estilos: `kit/herramientas/sonido.py` y la skill `sonido-y-voz`. Las reglas de arriba valen igual.

Las grabaciones son de dominio público (CC0) y se bajan de su página de origen. El banco no se sube al repo ni se reparte suelto: `kit/sonidos/LICENCIA.md`.
