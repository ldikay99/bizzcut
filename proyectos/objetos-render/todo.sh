#!/usr/bin/env bash
# Repite todos los renders finales de este proyecto (por CPU).
K=$(cd "$(dirname "$0")/../../kit/estilos/objeto-render" && pwd); P=$(cd "$(dirname "$0")" && pwd); cd "$K"
R="nice -n 15 ionice -c3 .venv/bin/python"
for o in minutos tomas silencios; do $R piezas/escenas.py $o $P/fotos/$o.png 1 128 | grep ' s$'; piezas/montar.sh $o $P/fotos/$o.png $P/salida/piezas/bizzcut_$o.jpg; done
for o in consola microfono camara claqueta play tijeras audifonos celular; do
  $R probar.py $o $P/salida/objetos/$o.png 1080 1350 128 | grep ' s$'; done
echo LISTO
