# Banco de sonidos y música BizzCut

Efectos de editor de reels y música original, todo propio o hecho con grabaciones de dominio público (CC0): se puede usar en cualquier pieza, también comercial. Lo que no se puede es revender el banco suelto. Condiciones en `LICENCIA.md` (borrador que el dueño debe aprobar).

## Qué hay

- **Efectos:** 534 sonidos en 26 carpetas (`camara/`, `teclado/`, `raton/`, `interfaz/`, `aire/`, `movimiento/`, `papel/`, `escritura/`, `oficina/`, `objetos/`, `golpes/`, `caidas/`, `rebotes/`, `dinero/`, `agua/`, `frio/`, `fuego/`, `madera/`, `metal/`, `vidrio/`, `tela/`, `cocina/`, `cuerpo/`, `pasos/`, `tiempo/`, `cinta/`). Casi todos son grabaciones reales editadas; los whooshes, subidas y bajadas son diseñados.
- **Música:** piezas originales en `musica/`, cada una en cinco versiones. La lista está en `musica/LISTA.txt`. Para oírlas de un tirón: `musica/muestra_musica.wav` (90 s; `muestra_musica.txt` dice en qué segundo empieza cada una).
- WAV de 48 kHz y 24 bits, estéreo, sin silencio al inicio y con el pico real por debajo de −1 dBTP.

## Cómo se nombran

`categoria/nombre_N.wav`. El número es la variación: `camara/obturador_1.wav` … `camara/obturador_6.wav` son seis disparos distintos, no copias.

## Cómo elegir

- `catalogo.json`: para qué sirve cada sonido (`uso`), etiquetas, duración, dónde está el ataque y el pico, niveles y origen.
- `hojas/<categoria>.png`: onda y espectrograma de cada grupo, para comparar variaciones de un vistazo.
- `muestras/muestra_banco.wav`: recorrido de 41 s por el banco; `muestra_banco.txt` dice qué suena en cada segundo.

## Usarlos en un video

En la partitura (`sonido.json`) se escribe el prefijo `banco:` y la clave sin número:

```json
"sonidos": { "foto": { "archivo": "banco:camara/obturador" } },
"cues": [[1.20, "foto", "cambia la escena"], [2.48, "foto", "otra"]]
```

Cada cue toma la variación siguiente, así nada se repite seguido. `"banco:camara/obturador_2"` fija una; `"var": [1, 3]` elige por número. El ancla (ataque, pico o inicio del archivo) ya viene puesta. Luego:

```
challenge/kit/sonido/.venv/bin/python kit/herramientas/sonido.py tu_sonido.json
```

Ejemplos que funcionan: `muestras/prueba/prueba_prefijo.json`, `muestras/sonido_idea_banco.json` y `muestras/sonido_invierno_banco.json`.

## Música

Cada pieza tiene su carpeta en `musica/` con cinco archivos: la pieza entera, `_30s` y `_15s` (cortes con final de verdad), `_bucle` (se repite sin salto) y `_voz` (despejada, sin melodía, para ir debajo de una voz). Todas a −14 LUFS. Tempo, tonalidad y tiempos fuertes están en `musica/catalogo.json`.

Los videos se siguen entregando también sin música: la música va aparte y solo cuando se pide.

## Rehacer o ampliar

Todo se genera con los programas de `scripts/` (entorno: `challenge/kit/sonido/.venv/bin/python`):

| Qué | Orden |
| --- | --- |
| Descargar una grabación CC0 comprobando su licencia | `scripts/bajar_cc0.py <número>` |
| Construir los efectos, el catálogo y los créditos | `scripts/construir.py` (o `scripts/construir.py camara/`) |
| Validar los efectos | `scripts/validar.py --detalle` |
| Hojas de espectrogramas | `scripts/hojas.py` |
| Grabar la música | `scripts/hacer_musica.py` |
| Revisar la música con medidas | `scripts/revisar_musica.py` |
| Pista de muestra | `scripts/muestra.py` |

Las recetas de los efectos están en `scripts/recetas.py`; las composiciones, en `scripts/canciones.py`. Las grabaciones de origen y los instrumentos se guardan en `fuentes/` (no hace falta repartirlos con el banco).

Los nombres publicados no cambian: lo nuevo se suma con nombres nuevos.

## Ponerle música a un video

`python scripts/a_medida.py <video>` vuelve a grabar la pieza elegida con el largo justo: entra donde se le dice, su acorde final cae en el golpe de cierre del video (ajustando el pulso unos pocos puntos) y queda por debajo de los efectos, agachándose bajo cada uno. También hace la mezcla de efectos sola cuidando los golpes: sube los flojos uno por uno y redondea solo la punta de los que se pasarían, en vez de empujar todo contra el limitador. La tabla `VIDEOS` del programa dice qué pieza va en cada video y por qué; las medidas quedan en `muestras/con_musica/LEEME.txt`.
