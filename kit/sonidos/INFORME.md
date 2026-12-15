# Informe · banco de sonidos y música BizzCut

Fecha: 2026-12-15. Carpeta: `/home/dikay/Documentos/bizzcut/kit/sonidos/`.

**No puedo oír.** Todo lo que sigue está aprobado por medidas y por imágenes (onda y espectrograma), no por oído. Efectos y música quedan **pendientes de tu oído**.

## Qué se hizo

### 1. Efectos: 534 sonidos en 26 categorías (165 grupos)

objetos 64 · interfaz 48 · aire 45 · teclado 40 · movimiento 29 · camara 28 · madera 26 · agua 22 · vidrio 19 · papel 18 · fuego 18 · tiempo 17 · frio 15 · metal 15 · cuerpo 15 · escritura 14 · oficina 13 · golpes 12 · raton 12 · rebotes 12 · dinero 11 · caidas 10 · cocina 10 · tela 9 · cinta 8 · pasos 4.

- Origen: 433 grabaciones CC0 editadas, 49 mezclas de grabaciones CC0 (17 con aire sintetizado), 31 pasadas de aire hechas con capas de grabaciones CC0 (whooshes, látigos, subidas, bajadas y deslizar; 27 llevan aire sintetizado de apoyo, 15 dB por debajo), 10 avisos tocados con instrumentos reales muestreados (CC0) y 11 de síntesis propia (vapor, resorte, pop suave).
- Las 229 grabaciones de origen son de BigSoundBank (Joseph Sardin). La licencia CC0 se comprobó en la página de cada una antes de descargarla; título, autor, dirección y fecha están en `CREDITOS.json`. No se usó nada de `/media/dikay/Archivos/Sounds` ni de `challenge/kit/sonido/banco`, ni sonidos de sistema de ningún fabricante.
- Formato: WAV 48 kHz, 24 bits, estéreo; pico real máximo del banco −1,5 dBTP; duración mediana 0,39 s.
- Lo pedido primero está: obturadores y cámaras (28), ratón (12), teclado con teclas sueltas, ráfagas corta/media/larga, barra, enter y celular (40), interfaz (48).

Archivos: `catalogo.json` (uso, etiquetas, duración, ataque, pico, niveles, ancla, origen y fuentes de cada sonido), `CREDITOS.json`, `hojas/<categoria>.png` (26 hojas), `LISTO_V1.txt`, `LEEME.md`, `LICENCIA.md`.

### 2. Prefijo `banco:` en `kit/herramientas/sonido.py`

`"archivo": "banco:camara/obturador"` toma el sonido del banco, turna las variaciones y usa el ancla del catálogo. Añadí además el ancla `cero` y la opción `"limitador": true`. Las partituras existentes no cambian de comportamiento (copia de antes: `/tmp/bizzcut-papelera/sonidos/sonido.py.antes`). Prueba: `muestras/prueba/prueba_prefijo.json`.

### 3. Música: 8 piezas originales, 5 versiones cada una (40 archivos)

`musica/<pieza>/`: entera, `_30s`, `_15s`, `_bucle`, `_voz`. Lista: `musica/LISTA.txt`. Datos (tempo, tonalidad, tiempos fuertes, secciones): `musica/catalogo.json`.

| Pieza | Género | Tempo | Dura | Armonía que suena = escrita |
| --- | --- | --- | --- | --- |
| cafe_tibio | lo-fi cálido | 80 | 82,5 s | 78 % |
| buen_pulso | funk | 104 | 63,2 s | 60 % |
| tarde_en_el_balcon | bossa | 132 | 68,6 s | 76 % |
| carta_sin_enviar | piano íntimo | 76 | 82,3 s | 85 % |
| dia_de_feria | acústica alegre | 116 | 60,9 s | 67 % |
| luces_bajas | house elegante | 120 | 67,3 s | 77 % |
| paso_a_paso | electrónica tranquila | 96 | 75,8 s | 92 % |
| calle_arriba | latino moderno | 96 | 68,2 s | 64 % |

- Composición escrita nota por nota en `scripts/canciones.py`: progresión, melodía de 8 compases con variación, sección B, arreglo que crece (entrada, A, B, A con más instrumentos, final) y acorde final. No imita canciones ni artistas.
- Instrumentos reales muestreados, todos CC0 (LICENSE comprobado en cada repositorio): VSCO 2 CE (piano vertical, marimba, glockenspiel, flauta, cellos), Virtuosity Drums (batería y percusión latina), Karoryfer Growlybass, Meatbass, Emilyguitar y Black and Green Guitars. Síntesis propia: piano eléctrico, colchón, sub y cuerda pulsada. Créditos: `musica/CREDITOS.json`.
- Ritmo humanizado (desvío de 2 a 12 ms y de volumen por nota), varias tomas por nota, swing en lo-fi y funk, ritardando en el final del piano.

### 4. Muestras

- `muestras/muestra_banco.wav` (41,2 s, 68 sonidos por categorías) y `muestra_banco.txt`.
- `muestras/idea_banco.mp4` y `muestras/invierno_banco.mp4`: los dos videos con sonido solo del banco (imagen copiada sin recodificar; originales intactos). Partituras: `muestras/sonido_idea_banco.json` y `sonido_invierno_banco.json`; audio: `sfx_idea_banco.wav`, `sfx_invierno_banco.wav`; comparación con la referencia: `idea_comparacion.png`, `invierno_comparacion.png`.

### 5. Programas (todo se rehace)

`scripts/`: `bajar_cc0.py`, `motor.py`, `sintesis.py`, `mezclas.py`, `instrumentos.py`, `recetas.py`, `construir.py`, `validar.py`, `hojas.py`, `muestra.py`, `resonorizar.py`, `banda.py`, `canciones.py`, `hacer_musica.py`, `revisar_musica.py`. Skill actualizada: `.claude/skills/sonido-y-voz/SKILL.md`.

## Qué se comprobó y cómo

**Efectos** (`scripts/validar.py`): 534 archivos, **0 errores**, 40 avisos. Comprueba formato, pico real ≤ −1 dBTP, silencio al inicio, clic al inicio y al final, recorte plano, continua, colas cortadas, nivel parejo dentro de cada grupo, variaciones falsas (correlación > 0,97) y archivos sin catalogar. Los avisos: 21 colas acortadas a propósito con fundido, 11 ataques tardíos en sonidos que son así (servir agua, llaves, tijeras) y 6 grupos con más de 2,5 dB entre variaciones (`dinero/moneda`, `objetos/trinquete`, `objetos/globo`, `objetos/cinta_adhesiva`, `madera/ramita`, `frio/hielo_derretir`).
Miré las hojas de teclado, aire, cámara, interfaz, objetos, agua, fuego y movimiento. Las otras 18 categorías solo pasaron el validador.

**Prefijo:** en la prueba los 10 cues caen con 0 ms de desfase; una clave mal escrita devuelve sugerencias.

**Resonorización frente a IDEA v1** (solo medí `sfx_idea.wav`, no usé su audio): mismos tiempos de cue; cada sonido aislado cae a menos de 25 ms de su fotograma; sonoridad −22,0 LUFS frente a −22,8 de la referencia (invierno: −20,4 frente a −21,2); nivel cue por cue dentro de unos ±3 dB. Los timbres no son los mismos: son equivalentes del banco.

**Música** (`scripts/revisar_musica.py`, resultados en `musica/revision.json`): 40 archivos, **0 fallos**, 1 aviso.
- Todas a −14,0 LUFS; pico real entre −3,4 y −1,7 dBTP; el máster recorta las crestas 4,3 dB como mucho.
- Afinación de cada instrumento medida nota por nota (corregí octavas mal rotuladas en marimba, glockenspiel, cellos, flauta y bajo).
- Ataques a 9–20 ms de mediana de la rejilla del compás (es la humanización, no un error).
- Tempo detectado igual al escrito en 6 de las 7 piezas medidas (el piano lleva ritardando y no se mide); en `calle_arriba` y en algunos cortes del funk el detector marca 2/3 del tempo, por la síncopa.
- Bucles: salto en la costura menor que entre dos muestras vecinas cualesquiera (0,003 a 0,028).
- Finales: el acorde final suena entre 1,2 y 12,8 s y se apaga más de 42 dB.
- El aviso: `carta_sin_enviar_voz` casi no tiene agudos (solo queda la mano izquierda del piano).

## Lo que las medidas no pueden decir

- Si las melodías gustan, si los instrumentos suenan naturales o a «MIDI», y si la mezcla es agradable. La armonía y el ritmo están donde los escribí; que sea buena música solo lo dice un oído.
- **Los whooshes rehechos** (ver «Segunda ronda») ya no son ruido filtrado, pero siguen siendo lo más arriesgado: el estirado y el cambio de tono de grabaciones pueden dejar un timbre raro que una medida no detecta. Escúchalos primero. Los anteriores están en `fuentes/versiones/aire_v1_sintesis/`.
- `dia_de_feria` es la pieza más brillante (pandereta, shaker y campanitas): puede resultar chillona.
- En los dos videos, la fogata queda como un fondo grave más continuo que en la referencia.

## Lo que falta o quedó distinto de lo pedido

- **Palmas:** no encontré palmadas sueltas CC0. «Día de feria» lleva chasquidos de dedos y pandereta en su lugar.
- **Guitarra eléctrica:** el repositorio CC0 trae la mayoría de las muestras dañadas; solo uso los golpes cortos que están íntegros (130 de 188). No hay guitarra eléctrica sostenida.
- No hay hip hop de batería seca ni pop alegre como piezas aparte: preferí 8 piezas terminadas.
- Los cortes de 30 s duran entre 27,3 y 30,0 s y los de 15 s entre 14,1 y 15,0 s, para que terminen en compás con su acorde final.
- `LISTO_V1.txt` sigue diciendo 156 sonidos (era la entrega V1); las claves publicadas siguen todas.

## Lo que te toca decidir

1. **Oír y descartar.** Empieza por `muestras/muestra_banco.wav`, los dos MP4 y las 8 piezas enteras. Lo que no te guste se quita de `scripts/recetas.py` o `scripts/canciones.py` y se reconstruye.
2. **Condiciones de `LICENCIA.md`.** Las redacté yo como borrador (uso comercial libre, sin crédito, prohibido registrarlo en Content ID). Son tuyas: revísalas antes de vender.
3. **Qué se reparte.** `fuentes/` pesa 7 GB (grabaciones e instrumentos de origen) y no hace falta entregarla; el banco y la música pesan menos de 1 GB.
4. **Whooshes:** ya se rehicieron con grabaciones; si alguno no pasa tu oído, dime cuál y de qué material lo quieres (tela, aire fino, pesado, papel).

## Segunda ronda (15 de diciembre)

**Sigo sin poder oír.** Todo lo que sigue está medido y mirado en espectrogramas, no escuchado.

### Whooshes, látigos, subidas, bajadas y deslizar, rehechos con grabaciones
- 31 sonidos (`aire/whoosh_corto|medio|largo|suave`, `aire/whip`, `movimiento/subida|bajada|deslizar`) con los mismos nombres, anclas y duraciones. Los anteriores están en `fuentes/versiones/aire_v1_sintesis/`.
- Capas de grabaciones CC0: vara, cuerda y espada cortando el aire, tela y abrigo, bandera, viento de foley, papel, soplo, cepillo. Estiradas y afinadas; el aire sintetizado queda de apoyo 15 a 18 dB por debajo (deslizar no lleva). Cada variación tiene su material: vara, tela, aire fino, objeto pesado, papel.
- Comparación con `aire/paso` (real) y con los viejos, en medianas:

| | pico en | grano de la envolvente | tono tras el pico | cruce de lado |
|---|---|---|---|---|
| `aire/paso` (real) | 27 % | 0,42 | ×0,87 | 5,1 dB |
| whooshes viejos (síntesis) | 42 % | 0,13 | ×0,99 | 1,6 dB |
| whooshes nuevos | 48 a 58 % | 0,21 a 0,30 | ×0,65 a ×0,94 (el suave no cae) | 4,4 a 5,5 dB |

- El acercamiento dura más que la salida, el tono cae al pasar y el sonido cruza de un lado al otro. El grano se acerca al real sin alcanzarlo.
- `aire/whoosh_largo_3` tenía una capa que entraba de golpe (los agudos subían 23 dB en 12 ms). Ahora la capa se toma de un tramo sin huecos; el mayor salto que queda en whooshes, subidas, bajadas y deslizar es de 13,5 dB (`aire/paso` real: 8). `aire/whip_2` marca 30 dB a propósito: es el chasquido de la tela.
- Los látigos nuevos son más graves que los viejos (centro 600 Hz frente a 5.600 Hz): son varas reales aceleradas. Es el cambio de carácter más grande; óyelos.

### Licencia
`LICENCIA.md` prohíbe revender o redistribuir el banco suelto o dentro de otra librería y aclara que las grabaciones CC0 originales siguen siendo de dominio público. Está marcada como borrador.

### Muestra de música
`musica/muestra_musica.wav`: 89,9 s, las 8 piezas en orden, unos 11 s de la sección más llena de cada una; `muestra_musica.txt` da el segundo de entrada.

### Mezcla final de los diez videos y de IDEA (`scripts/a_medida.py`)
Medidas completas en `muestras/con_musica/LEEME.txt` y `medidas.json`.

- **Solo efectos (`salida/video.mp4`).** Para llegar a −17 LUFS subiendo toda la mezcla, el limitador tenía que reducir entre 10 y 24 dB en los golpes. Ahora cada efecto se acerca al nivel medio (los flojos suben hasta 5 dB, los muy fuertes bajan hasta 6,5 dB), a los golpes que aun así se pasarían se les redondea solo la punta del ataque, y el limitador general reduce entre 3,2 y 5,9 dB. **Los diez quedan en −18 LUFS, no en −17**: ninguno llegaba a −17 sin redondear alguna punta más de 4 dB. Pico real entre −1,6 y −1,3 dBTP.
- **Lo que eso cuesta:** en cada video hay entre 7 y 26 golpes con la punta redondeada; en los peores (04, 06, 07, 09) alguna punta pierde 11 o 12 dB y el cuerpo del golpe hasta 3,8 dB. Efectos sueltos con tanto silencio no dan −18 LUFS sin tocar los ataques: sin tocarlos quedarían entre −21 y −27. Si prefieres golpes intactos, hay que aceptar ese nivel.
- **Con música (`salida/video_con_musica.mp4`).** La pieza se vuelve a grabar con el largo justo (no se corta ni se funde una canción larga): entra en un momento del video, el pulso se ajusta entre −3 % y +4,9 % (IDEA +5,6 %) y su acorde final cae en el golpe de cierre. −14,0 a −14,7 LUFS, pico real −2,4 a −1,2 dBTP, limitador 2,4 a 5,8 dB. La imagen se copia sin recodificar (misma huella).
- **Efectos por encima, con matices.** La música se agacha hasta 12 dB bajo cada efecto. En 01, 04, 05, 06, 07, 08, 09 y 10 cada efecto queda entre 7 y 8 dB (mediana) sobre la música que suena con él. **En 02 queda en 5,4 dB, y en 03 e IDEA solo en 2 dB**: son piezas con efectos suaves y casi continuos (rotulador, papel, fogata), y con −14 LUFS de total no cabe más margen. Para darles más aire habría que bajar el total de esos tres a unos −16.
- En suma de energía la música va 2 a 4 dB por encima de los efectos en todos: es lo que hace falta para −14 LUFS con efectos tan espaciados.
- Canciones: 01 Calle arriba · 02 Día de feria · 03 Tarde en el balcón · 04 Luces bajas · 05 Café tibio · 06 Carta sin enviar · 07 Paso a paso · 08 Luces bajas · 09 Buen pulso · 10 Tarde en el balcón · IDEA Día de feria. Las ocho piezas se usan; dos se repiten.
- En `01`–`05/mezcla.wav` y `06`–`10/trabajo/sfx_final.wav` quedan las mezclas anteriores de sus autores; las vigentes están en `kit/sonidos/muestras/con_musica/<video>_efectos.wav` y `<video>.wav`.
- `muestras/idea_banco.mp4` no se tocó; `idea_banco_con_musica.mp4` usa sus mismos tiempos con los efectos nivelados uno por uno.
- En el 02 comprobé contra `video.html` que los golpes siguen donde toca tras el cambio: las piezas crecen en 13,52 s (efecto en 13,50) y asientan en 13,86 s (golpe en 13,86).

### Banco cerrado
`CERRADO.txt`: 534 efectos, 8 piezas en 40 archivos, 0 errores en ambos validadores.

### Te toca decidir
1. Si −18 LUFS con puntas redondeadas es el punto correcto para los videos sin música, o prefieres más bajo y sin tocar.
2. Si 02, 03 e IDEA con música se quedan en −14,6 con poco margen o bajan a −16 con los efectos más claros.
3. El carácter grave de los látigos nuevos.
