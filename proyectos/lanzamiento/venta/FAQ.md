# Preguntas frecuentes

Respuestas honestas. Los tiempos se midieron el 2026-12-15 en un computador de escritorio con Linux, 8 hilos y 15 GB de memoria, sin usar la tarjeta gráfica y con otros trabajos corriendo a la vez. En un equipo libre deberían ser iguales o mejores; en un portátil viejo, peores.

## Antes de comprar

**¿Qué es exactamente?**
Una carpeta con motores de dibujo, plantillas, estilos y guías escritas para que una IA las siga. Tú le escribes a la IA lo que quieres; ella edita un archivo corto, corre un comando y te entrega la imagen o el video.

**¿Necesito saber diseñar o programar?**
No. Sí necesitas abrir una terminal y copiar una línea para instalar. La guía lo explica paso a paso.

**¿Qué IA necesito? ¿Viene incluida?**
No viene incluida. Necesitas una IA que trabaje dentro de tu computador: que lea archivos y ejecute comandos. BizzCut se hizo y se probó con Claude Code. Trae instrucciones para Codex, Gemini CLI y Cursor, pero con esas no lo hemos probado igual de a fondo. Un chat en el navegador no sirve.

**¿Cuánto cuesta la IA?**
Lo define su proveedor y cambia. Revisa el precio vigente en su página antes de comprar BizzCut. Es un gasto aparte y mensual en la mayoría de los casos.

**¿En qué computador funciona?**
macOS, Linux y Windows con WSL (Ubuntu dentro de Windows). Con 8 GB de memoria alcanza y no hace falta tarjeta gráfica. Ocupa hasta 1,5 GB instalado.

**¿Está probado en todos?**
La instalación completa, una imagen y un video se probaron de principio a fin en Linux, en una carpeta nueva y sin permisos de administrador. En macOS y en Windows con WSL los pasos son los mismos y el instalador los contempla, pero todavía no se probó en equipos reales. Si no logras instalarlo, aplica la política de reembolso.

**¿Funciona en el celular o en una tableta?**
No.

## Tiempos

**¿Cuánto tarda instalar?**
Un minuto y medio si el equipo ya tiene Chrome y ffmpeg; tres minutos y medio si tiene que descargarlos (medido con buena conexión). Con internet lento, hasta diez.

**¿Cuánto tarda una imagen?**
De 3 a 5 segundos de cálculo. Con lo que la IA tarda en entender el pedido, escribir y revisar, de 1 a 3 minutos.

**¿Y un video?**
Un video de 6 segundos son 180 imágenes: unos dos minutos y medio de cálculo (150 segundos medidos). Las fotos de control para revisarlo antes tardan segundos.

**¿Y algo que no esté en las plantillas?**
Una escena o un estilo nuevo se construye conversando con la IA: desde media hora, con varias idas y vueltas. No es un botón.

## Qué hace y qué no

**¿Edita mis videos grabados?**
No. No corta tomas, no quita silencios y no pone subtítulos sobre alguien hablando.

**¿Genera fotos de personas o de mi producto?**
No. No usa generadores de imágenes. Dibuja letras, objetos y fondos calculados; por eso los textos salen exactos. Tu logo sí aparece, tal como lo entregues.

**¿Tiene voz o música?**
No genera voces. La edición sin sonidos entrega videos mudos; puedes poner el audio en la aplicación donde publicas.
La edición con sonidos trae un banco propio de efectos (534 al 2026-12-15; el número vigente está en `bizzcut-estudio/paquetes/CONTENIDO_SONIDOS.txt`). También trae 8 piezas de música original, en una descarga aparte de unos 180 MB. [Publicar esta frase solo después de escuchar la música; la cantidad vigente está en ese mismo archivo.]

**¿Publica por mí?**
No. Te entrega los archivos; tú publicas.

**¿Las piezas se van a ver iguales a las de otros compradores?**
El estilo de letras de material es reconocible. Cambian tu marca, tus colores, tu texto y tus objetos, y hay ocho estilos más. Si quieres algo que nadie más tenga, puedes construir un estilo propio con tu IA.

**¿Me va a vender más?**
No lo sabemos y no lo prometemos. BizzCut hace las piezas; que vendan depende de tu oferta, tu público y tu constancia.

## Uso y licencia

**¿Puedo usarlo para mis clientes?**
Sí: puedes hacer contenido para terceros y cobrar por ese servicio. Les entregas las piezas, no BizzCut.

**¿Puedo compartirlo con un colega o revenderlo?**
No. La licencia es para quien compra. [DEFINIR si habrá licencia de equipo.]

**¿De quién son las piezas?**
Tuyas (o de tu cliente). No tienes que mencionar a BizzCut.

**¿Mis archivos se suben a algún lado?**
BizzCut no sube nada: todo se calcula en tu computador. Tu IA sí envía a su proveedor lo que le escribes y los archivos que lee, según sus condiciones.

## Si algo sale mal

**¿Y si no me funciona?**
`node bizzcut.mjs diagnostico` dice qué falta y cómo arreglarlo. La guía de problemas cubre los tropiezos más probables. Si aun así no sale tu primera pieza, escribe a [SOPORTE] o pide el reembolso según la política.

**¿Hay actualizaciones?**
[DEFINIR: qué incluye la compra y por cuánto tiempo.]

**¿Hay soporte?**
[DEFINIR: canal y tiempo de respuesta.]
