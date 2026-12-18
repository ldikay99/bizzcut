# Auditoría del banco de sonidos (2026-10-31, rama `sound-realism`)

Cada sonido se midió contra sonidos REALES de su tipo (274 grabaciones y efectos CC0 verificados archivo por archivo; solo se guardan sus números en `studio/sound/real_refs.json`). "Suena a" = el tipo de los sonidos reales más parecidos (lectura por vecinos más cercanos, 14 medidas de espectro y envolvente). "Distancia" = qué tan lejos está de los 3 sonidos reales más parecidos de su mismo tipo (0 = indistinguible; entre sonidos reales del mismo tipo la media es 3.232). "Familia" = la lectura cae en la familia del nombre (clic / tecla / interruptor; aire; pop / gota; tono; cine...).

- Antes: 190 archivos · se leen como su nombre: 14.2 % primero, 25.3 % entre los 3 primeros, 38.4 % en su familia · distancia media 3.528.
- Después: 196 archivos · 28.1 % primero, 43.4 % entre los 3 primeros, 73.5 % en su familia · distancia media 2.732.
- Techo de la medida (los sonidos reales leídos contra los otros reales): 19.7 % primero, 42.7 % entre los 3, 53.6 % en su familia, distancia 3.232. Con 40 tipos parecidos entre sí la lectura exacta es difícil hasta para sonidos reales; la familia y la distancia son las cifras que importan.

| tipo | el nombre promete | antes: suena a · rasgos medidos | distancia antes -> después | veredicto | después: suena a |
|---|---|---|---|---|---|
| `answer` | dos notas que suben (llamada atendida) | bubble (0/5 en su familia) · tono casi puro; decae muy lento (134 vs 10 ms a -20 dB); envolvente lisa de máquina | 4.859 -> 5.228 | rehecho (modelo físico / espectral) | bubble, success (2/5 en su familia) |
| `bubble` | una burbuja de agua que sube (mensaje que llega) | bubble (5/5 en su familia) · sin aire arriba de 8 kHz; envolvente lisa de máquina | 2.19 -> 2.041 | rehecho (modelo físico / espectral) | bubble (5/5 en su familia) |
| `card` | una carta o tarjeta que cae en la mesa | pop_soft (0/5 en su familia) · sin aire arriba de 8 kHz; mucho más opaco que uno real (460 vs 2885 Hz) | 5.061 -> 2.778 | rehecho con grabaciones CC0 reales | paper, toggle_off (0/5 en su familia) |
| `chime` | una corrida de notas | bubble, success (4/5 en su familia) · tono casi puro; mucho más opaco que uno real (986 vs 3790 Hz); envolvente lisa de máquina | 3.157 -> 3.35 | rehecho (modelo físico / espectral) | bubble, mallet, success (4/5 en su familia) |
| `click` | un clic real de mouse o interruptor: transitorio corto, brillante, con su soltada | knock, pop_soft (0/5 en su familia) · mucho más opaco que uno real (2096 vs 6360 Hz); envolvente lisa de máquina | 4.932 -> 2.633 | rehecho (modelo físico / espectral) | click, shutter, toggle_on (5/5 en su familia) |
| `cut_hit` | un golpe corto de corte | drip, knock, stamp (4/5 en su familia) · envolvente lisa de máquina | 3.183 -> 3.132 | rehecho (modelo físico / espectral) | cut_hit, impact (5/5 en su familia) |
| `drip` | una gota de agua con su glissando | bubble, pop_soft (5/5 en su familia) · sin aire arriba de 8 kHz; envolvente lisa de máquina | 2.793 -> 2.645 | rehecho (modelo físico / espectral) | bubble, knock (3/5 en su familia) |
| `drop` | un objeto que cae en su lugar | pop_soft (0/5 en su familia) · tono casi puro; sin aire arriba de 8 kHz; mucho más opaco que uno real (657 vs 4957 Hz) | 6.296 -> 2.8 | rehecho (modelo físico / espectral) | toggle_off (5/5 en su familia) |
| `error` | un error suave (nunca una alarma) | bubble (0/5 en su familia) · tono casi puro; sin aire arriba de 8 kHz; envolvente lisa de máquina | 3.629 -> 3.51 | rehecho (modelo físico / espectral) | bubble, chime, success (2/5 en su familia) |
| `glitch` | un glitch digital | bubble, send, swoosh_up (0/5 en su familia) · mucho más opaco que uno real (1079 vs 2334 Hz); demasiado corto (56 vs 165 ms a -20 dB) | 4.485 -> 4.447 | rehecho (modelo físico / espectral) | bubble, knock, send, swoosh_up (0/5 en su familia) |
| `impact` | un impacto de cine | impact, whoosh (2/3 en su familia) · sin aire arriba de 8 kHz | 2.774 -> 2.43 | rehecho (modelo físico / espectral) | impact (5/5 en su familia) |
| `key` | una tecla real | drop, key (5/5 en su familia) · envolvente lisa de máquina | 1.803 -> 1.803 | se mantiene (grabación CC0 real) | drop, key (5/5 en su familia) |
| `knock` | golpe en madera con su cuerpo | knock, pop_soft (3/5 en su familia) · mucho más brillante que uno real (1145 vs 460 Hz); demasiado corto (14 vs 34 ms a -20 dB); envolvente lisa de máquina | 2.149 -> 2.397 | rehecho (modelo físico / espectral) | knock (5/5 en su familia) |
| `mallet` | una nota de mazo (glockenspiel, marimba) | bubble, success (1/5 en su familia) · sin aire arriba de 8 kHz; mucho más opaco que uno real (1140 vs 2297 Hz) | 3.05 -> 2.45 | rehecho (modelo físico / espectral) | bubble, mallet (2/5 en su familia) |
| `notify` | una notificación de dos notas | success (5/5 en su familia) · decae muy lento (349 vs 74 ms a -20 dB) | 3.405 -> 3.314 | rehecho (modelo físico / espectral) | success (5/5 en su familia) |
| `paper` | una página que pasa | toggle_off (0/5 en su familia) · envolvente lisa de máquina | 2.296 -> 2.397 | rehecho con grabaciones CC0 reales | paper, toggle_off (4/5 en su familia) |
| `pick` | levantar un objeto | key (5/5 en su familia) · demasiado corto (10 vs 83 ms a -20 dB); envolvente lisa de máquina | 3.16 -> 2.787 | rehecho (modelo físico / espectral) | toggle_off (5/5 en su familia) |
| `pop` | un pop redondo de burbuja / corcho | pop_soft (5/5 en su familia) · sin aire arriba de 8 kHz; mucho más opaco que uno real (478 vs 1216 Hz); envolvente lisa de máquina | 3.086 -> 2.434 | rehecho (modelo físico / espectral) | drop, pop_soft (4/5 en su familia) |
| `pop_soft` | un pop suave de interfaz | bubble, knock, pop_soft (4/5 en su familia) · sin aire arriba de 8 kHz | 2.011 -> 1.829 | rehecho (modelo físico / espectral) | pop_soft (5/5 en su familia) |
| `reveal` | un brillo suave sin golpe | error, success (5/5 en su familia) · envolvente lisa de máquina | 3.027 -> 2.594 | rehecho (modelo físico / espectral) | success (5/5 en su familia) |
| `ring` | un timbre de teléfono (sin chicharra) | notify, success (5/5 en su familia) · envolvente lisa de máquina | 3.073 -> 3.192 | rehecho (modelo físico / espectral) | success (5/5 en su familia) |
| `riser` | una subida larga de tensión | card (0/3 en su familia) · mucho más brillante que uno real (2829 vs 1191 Hz); demasiado corto (36 vs 838 ms a -20 dB); envolvente lisa de máquina | 4.325 -> 3.308 | rehecho (modelo físico / espectral) | swell, typing (2/5 en su familia) |
| `scan` | un haz que escanea | bubble, card (0/5 en su familia) · mucho más brillante que uno real (4190 vs 646 Hz); envolvente lisa de máquina | 3.961 -> 3.191 | rehecho (modelo físico / espectral) | success (0/5 en su familia) |
| `send` | un barrido de aire corto (mensaje enviado) | key (0/5 en su familia) · mucho más brillante que uno real (2403 vs 330 Hz); envolvente lisa de máquina | 3.609 -> 2.613 | rehecho (modelo físico / espectral) | pick, swish (4/5 en su familia) |
| `shutter` | el obturador de una cámara | bubble, drip, pop_soft, shutter (1/5 en su familia) · mucho más opaco que uno real (2148 vs 5935 Hz); demasiado corto (15 vs 34 ms a -20 dB) | 4.25 -> 1.817 | rehecho con grabaciones CC0 reales | shutter, toggle_off (5/5 en su familia) |
| `stamp` | un sello de goma sobre papel | knock, toggle_on, whoosh (2/5 en su familia) · mucho más brillante que uno real (1077 vs 369 Hz); envolvente lisa de máquina | 2.811 -> 2.543 | rehecho (modelo físico / espectral) | key, tick (0/5 en su familia) |
| `sub_drop` | una caída de sub-graves | sub_drop (3/3 en su familia) | 3.275 -> 2.854 | rehecho (modelo físico / espectral) | cut_hit, sub_drop (5/5 en su familia) |
| `success` | un acorde de logro | success (5/5 en su familia) | 1.961 -> 2.126 | rehecho (modelo físico / espectral) | success (5/5 en su familia) |
| `swell` | un platillo al revés | paper, shutter, swish, swoosh_down (0/5 en su familia) · mucho más opaco que uno real (2506 vs 5416 Hz) | 3.042 -> 1.718 | rehecho (modelo físico / espectral) | swell (5/5 en su familia) |
| `swish` | un movimiento corto de aire | toggle_off (0/5 en su familia) · siseo plano de ruido; mucho más brillante que uno real (5843 vs 693 Hz); envolvente lisa de máquina | 3.254 -> 1.973 | rehecho (modelo físico / espectral) | pick (0/5 en su familia) |
| `swoosh_down` | un barrido que cae | pick (0/5 en su familia) · envolvente lisa de máquina | 3.196 -> 2.461 | rehecho (modelo físico / espectral) | swish, whoosh (5/5 en su familia) |
| `swoosh_up` | un barrido que sube hacia algo | card (0/5 en su familia) · mucho más brillante que uno real (2340 vs 921 Hz); envolvente lisa de máquina | 3.328 -> 2.577 | rehecho (modelo físico / espectral) | swish (5/5 en su familia) |
| `tap` | un dedo tocando vidrio o una pantalla | pop_soft (0/5 en su familia) · tono casi puro; sin aire arriba de 8 kHz; mucho más opaco que uno real (405 vs 2788 Hz) | 4.443 -> 3.052 | rehecho (modelo físico / espectral) | error, knock (4/5 en su familia) |
| `tick` | un tic mecánico chico (reloj, perilla, contador) | pop_soft (0/5 en su familia) · tono casi puro; envolvente lisa de máquina | 3.414 -> 2.54 | rehecho (modelo físico / espectral) | key, tick, toggle_off (5/5 en su familia) |
| `toggle_off` | un interruptor que se apaga | pop_soft (0/5 en su familia) · sin aire arriba de 8 kHz; mucho más opaco que uno real (704 vs 4548 Hz); envolvente lisa de máquina | 5.177 -> 2.002 | rehecho (modelo físico / espectral) | key (5/5 en su familia) |
| `toggle_on` | un interruptor que se enciende | bubble, pop_soft (0/5 en su familia) · sin aire arriba de 8 kHz; mucho más opaco que uno real (867 vs 3840 Hz); decae muy lento (89 vs 20 ms a -20 dB) | 4.374 -> 2.566 | rehecho (modelo físico / espectral) | key, toggle_off (5/5 en su familia) |
| `typing` | tecleo real | typing (1/1 en su familia) · siseo plano de ruido; mucho más brillante que uno real (4774 vs 2318 Hz); demasiado corto (17 vs 109 ms a -20 dB) | 3.09 -> 3.09 | se mantiene (grabación CC0 real) | typing (1/1 en su familia) |
| `whip` | un latigazo de aire muy corto | toggle_off (0/5 en su familia) · siseo plano de ruido; mucho más brillante que uno real (6556 vs 181 Hz); envolvente lisa de máquina | 5.224 -> 2.886 | rehecho (modelo físico / espectral) | key, swoosh_down, toggle_on, whip (2/5 en su familia) |
| `whoosh` | aire que pasa con acercamiento y alejamiento (Doppler) | key, toggle_off (0/5 en su familia) · siseo plano de ruido; mucho más brillante que uno real (3873 vs 441 Hz); envolvente lisa de máquina | 3.783 -> 2.517 | rehecho (modelo físico / espectral) | knock, swish (3/5 en su familia) |
| `whoosh_thump` | un whoosh grande que aterriza en un golpe | card, stamp, swish, whoosh_thump (3/5 en su familia) | 3.765 -> 3.537 | rehecho (modelo físico / espectral) | error, stamp, swish, whoosh (2/5 en su familia) |

Nombres que mentían y cómo se arreglaron (se reconstruyó el sonido; ningún nombre de evento cambió, nada se rompe):
- `tick`: era un "ting" de vidrio; ahora es un tic mecánico (escape de reloj, perilla, trinquete, contador).
- `drop`: era un cerrojo que se traba; ahora es un objeto que aterriza en su lugar y encaja.
- `tap`: era un golpe sordo; ahora es la yema de un dedo sobre vidrio.
- `pick`: era un tic de plástico; ahora es el roce de levantar algo.
- `error`: eran dos tonos de prueba; ahora son dos notas graves de madera apagadas (nunca alarma).
- `whoosh` / `swish` / `whip`: eran ráfagas de siseo que arrancaban en el pico; ahora son pasadas de aire con acercamiento, Doppler, peine del reflejo del piso y alejamiento.
- `riser`: duraba 0,7-1,1 s; ahora es una subida de 1,8-3 s que termina en su pico (el evento) y florece en su sala.
- `notify` / `ring` / `answer` / `success` / `chime` / `mallet` / `reveal`: eran tonos FM; ahora son instrumentos de mazo (marimba, vibráfono, glockenspiel, kalimba, celesta, vidrio) con golpe, resonador y placa.
- `card`, `paper`, `shutter`: ahora son grabaciones CC0 reales (cartas, páginas, cámaras).
- Ninguno se renombró ni se quitó: el sonido se rehízo para que diga lo que el nombre promete.
