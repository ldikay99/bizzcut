#!/usr/bin/env bash
# Sustituto de calco.sh para el servidor, que no tiene Chrome: copia una calcomanía ya hecha en la PC.
# remoto.sh lo instala allá con el nombre calco.sh. Mismos argumentos que calco.sh.
# La clave sale de archivo#opciones, ancho, alto, escala y SELLO (contenido de los HTML); nunca de la ruta.
clave() { printf '%s\n' "$(basename "${1%%#*}")#${1#*#}" "$3" "$4" "${5:-4}" "$SELLO" | sha256sum | cut -c1-24; }
[ "$1" = --clave ] && { shift; clave "$@"; exit; }
k=$(clave "$@"); listo="$R3D/calcos/$k.png"
[ -s "$listo" ] && exec cp "$listo" "$2"
# Falta: deja el pedido (archivo#opciones, ancho, alto, escala) para que remoto.sh la haga en la PC y reintente.
printf '%s\t%s\t%s\t%s\n' "$(basename "${1%%#*}")#${1#*#}" "$3" "$4" "${5:-4}" > "$R3D/trabajos/$TRABAJO.falta"
exit 3
