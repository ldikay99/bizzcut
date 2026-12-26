# Guía para el equipo

Para pedirle videos a tu IA sin saber programar. La primera vez instalas (una tarde, casi todo es esperar); después solo escribes lo que quieres.

- [Instalar en Mac](#instalar-en-mac)
- [Instalar en Windows](#instalar-en-windows)
- [Pedir un video](#pedir-un-video)
- [Ejemplos para copiar](#ejemplos-para-copiar)
- [Si algo sale mal](#si-algo-sale-mal)

## Instalar en Mac

### Antes de empezar
- Necesitas unos **15 GB libres**, buen internet y ser administrador de tu Mac (que tu contraseña sirva para instalar programas).
- Mira qué Mac tienes: menú de la manzana, arriba a la izquierda, **Acerca de este Mac**.
  - **Chip M1, M2, M3 o más nuevo** y macOS 15 o más nuevo: es lo ideal.
  - **Procesador Intel**, o un macOS anterior al 15: puede funcionar, pero Homebrew, el instalador de programas que se usa aquí, ya no prepara versiones nuevas para esos equipos. Algunos programas pueden tardar horas en instalarse o fallar. Si te pasa, avisa antes de pelear con eso.

### 1. Abre la Terminal
Es una ventana donde se escriben órdenes en vez de hacer clic. Presiona **Comando (⌘) + barra espaciadora**, escribe `Terminal` y presiona **Enter**.

Para cada paso: copia el renglón completo, pégalo en la Terminal con **⌘ + V** y presiona **Enter**. Espera a que termine: vuelve a aparecer tu nombre con un `%` al final. Que salga mucho texto es normal.

### 2. Instala Homebrew
```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```
- Pide la **contraseña de tu Mac**. Mientras la escribes **no se ve nada**, ni puntos. Escríbela igual y presiona Enter.
- Cuando diga `Press RETURN/ENTER to continue`, presiona Enter.
- Al terminar muestra **Next steps** con unos renglones. Cópialos y pégalos también: son los que le enseñan a la Terminal dónde quedó Homebrew.

Comprueba:
```bash
brew --version
```
Debe salir algo como `Homebrew 7.…`. Si dice `command not found`, cierra la Terminal, ábrela otra vez y repite.

### 3. Entra a GitHub con tu cuenta
GitHub es donde está guardado BizzCut. Si no tienes cuenta, créala gratis en https://github.com/signup. Usa **la tuya**, no la de otra persona.
```bash
brew install gh
gh auth login
```
Te hace cuatro preguntas. Muévete con las flechas y elige con Enter:

| Pregunta | Elige |
|---|---|
| Where do you use GitHub? | `GitHub.com` |
| Preferred protocol | `HTTPS` |
| Authenticate Git with your GitHub credentials? | `Yes` |
| How would you like to authenticate? | `Login with a web browser` |

Muestra un código de 8 letras. Cópialo, presiona Enter, se abre el navegador, pega el código y autoriza. En la Terminal debe decir `Logged in as` y tu usuario.

### 4. Baja BizzCut e instálalo
```bash
cd ~
gh repo clone ldikay99/bizzcut
cd bizzcut
./instalar.sh
```
Tarda, y mucho depende de tu internet. Puede pedir la contraseña otra vez. Déjalo trabajando con el Mac enchufado.

Al final debe decir **Todo listo**. Si algún renglón sale con una ✗ roja, corre `./instalar.sh` de nuevo: no repite lo que ya está bien.

### 5. Abre tu IA en la carpeta
BizzCut quedó en tu carpeta personal: en Finder, **Ir → Inicio → bizzcut**.
- **App de Claude:** entra en la parte de código (Claude Code), elige la carpeta `bizzcut` y escribe tu pedido.
- **Otra IA que trabaje con carpetas:** abre ahí la misma carpeta y empieza con: *Lee AGENTS.md.*

Un chat normal en el navegador no sirve para esto: no puede abrir la carpeta ni hacer el video.

### Para tener la última versión
```bash
cd ~/bizzcut
git pull --autostash
```
Si habla de `CONFLICT`, no fuerces nada: pídele a tu IA «actualiza el repo sin perder mis proyectos».

## Instalar en Windows
1. Abre el menú Inicio, escribe `PowerShell` y presiona Enter.
2. Pega estos renglones, uno por uno. En el tercero responde lo mismo que en la tabla de arriba.
   ```powershell
   winget install --id Git.Git -e
   winget install --id GitHub.cli -e
   ```
   Cierra PowerShell y ábrelo otra vez.
   ```powershell
   gh auth login
   cd $HOME
   gh repo clone ldikay99/bizzcut
   cd bizzcut
   powershell -ExecutionPolicy Bypass -File instalar.ps1
   ```
3. Si Windows pregunta si permites cambios, di que sí. Al final debe decir **Todo listo**.

Para saber qué te falta sin instalar nada: `powershell -ExecutionPolicy Bypass -File instalar.ps1 -Revisar`.

En **Linux**: `./instalar.sh --con-cine`.

## Pedir un video

### Qué escribir
Seis cosas, en tus palabras. Si falta alguna, la IA propone o pregunta.
1. **Qué negocio es** y qué vende.
2. **Qué quieres que haga quien lo ve:** que comente una palabra, que escriba, que reserve.
3. **Para qué es el video:** el problema que resuelve, cómo se hace lo que vendes, algo nuevo que quieres mostrar o conseguir seguidores. De aquí sale la historia.
4. **Qué gana tu cliente:** su local lleno de luz, su casa hecha. Eso es lo que se levanta al final, como una maqueta.
5. **Qué no se puede decir** (precios, promesas, marcas de otros).
6. **Dónde está el material:** arrástralo a la conversación o di en qué carpeta está.

### Qué material dar
| Material | Cómo |
|---|---|
| **Logo** | PNG sin fondo o SVG, grande. Una captura de Instagram se ve mal |
| **Color de la marca** | El código (`#12a594`) o el logo, y la IA lo saca |
| **Pantallas del producto** | Capturas o grabación de pantalla **en vertical**, sin datos de clientes reales |
| **Datos** | Solo los que sean ciertos. La IA no debe inventar cifras ni testimonios |

### Qué va a pasar
1. Te muestra el **guion en una tabla**. Léelo como si no conocieras el negocio: ¿te quedarías?
2. Te muestra **unas fotos** de cómo se va a ver. **Este es el momento de cambiar cosas:** aquí cuesta segundos y después, minutos u horas.
3. Te muestra **de 2 a 4 variantes** de esas fotos, con letra. Eliges tú: «la B», o «el color de la A con la luz de la C».
4. Te dice **cuánto va a tardar** y hace un borrador pequeño, sin sonido. Si lo quieres con sonido, pídelo.
5. Miras el borrador, pides cambios y saca el final.

### Cómo pedir cambios
Di **el segundo y qué viste**, no solo que no te gusta: *«En el segundo 5 la palabra Notas sigue ahí cuando la cámara ya se fue»*, *«El final se siente vacío»*, *«La carne cae y no suena»*, *«Ese sonido no parece de vidrio»*.

Antes de aprobar, míralo **en tu celular**: y si pediste sonido, otra vez con audífonos. **El sonido lo decides tú:** la IA mide el volumen, pero no sabe si cada sonido encaja con lo que se ve.

### Las versiones
- Cada video que te entregan tiene su número: **v1, v2, v2b, v3…** Pide los cambios con él: *«en la v3, segundo 8»*.
- **Ninguna se reemplaza ni se borra.** Todas quedan en `proyectos/<tu proyecto>/versiones/`, cada una con lo necesario para repetirla.
- ¿Te gustaba más la anterior? Dilo así: *«volvamos a la v2 y cámbiale solo el final»*.

## Ejemplos para copiar
Cambia lo que está entre corchetes.

**Restaurante**
> Quiero un reel cinematográfico para [nombre], una hamburguesería. Que la hamburguesa se arme sola, capa por capa: pan, carne a la brasa, queso, tomate y pan. Que al final comenten «MENÚ». El logo está en la carpeta. No digas precios.

**Clínica**
> Reel cinematográfico para [nombre], clínica dental. El problema: las citas están en un cuaderno, en el chat, en llamadas y en notas. La solución: una sola agenda. Que al final se levante la clínica con sus luces. Te paso dos capturas en vertical. Que comenten «CITA». No prometas resultados médicos.

**Inmobiliaria**
> Reel para [nombre], vendemos apartamentos sobre planos. Muestra que el comprador hoy recibe la información por PDF, chat, correo y llamadas, y con nosotros la tiene en un solo lugar. Que al final se levante la casa. Uso esta grabación de la página. Que comenten «PLANOS».

**Constructora**
> Que una casa se construya sola por etapas: terreno, base, muros, techo y al final se encienden las luces mientras cae la tarde. Es para [nombre]. Que comenten «OBRA». Es una casa de ejemplo, no digas que es un proyecto nuestro.

**Tienda**
> Vendemos cajas de regalo personalizadas. Que la caja se arme sola: base, papel de seda, taza, vela, chocolates, tapa y lazo. Colores [crema y vino]. Que comenten «REGALO» y les paso el catálogo.

**Software**
> Reel para [nombre], un sistema de inventario. Hoy el cliente lo lleva en hojas de cálculo, papel, fotos y memoria. Te paso la grabación de la pantalla cuando entra una venta y el inventario baja solo. Que comenten «STOCK». Usa solo datos de demostración.

**Anuncio sin personas, en varias versiones**
> Quiero un video corto para [nombre], un salón de belleza. El problema: escriben de noche a pedir cita y nadie contesta. La solución: se les responde al momento y la cita queda apartada. Muéstrame tres versiones distintas antes de hacer el video. Que comenten «CITA». Lo necesito vertical y horizontal.

**¿Otra cosa que no sea cine?** Pídela igual: BizzCut también hace imágenes, carruseles, historias, memes y reels con personas. Hay 72 ideas en `docs/ideas/`.

## Si algo sale mal
| Qué ves | Qué hacer |
|---|---|
| `command not found: brew` | Faltó pegar los renglones de **Next steps** (paso 2). Cierra y abre la Terminal |
| `permission denied: ./instalar.sh` | `bash instalar.sh` |
| `No such file or directory` | No estás en la carpeta: `cd ~/bizzcut` y repite |
| Se cortó el internet | Repite la misma orden: sigue donde iba |
| «Falta Blender» o «Falta el banco de sonidos» | Pídele a tu IA: «instala lo que falta de cine-producto» |
| El video sale mudo | Es lo normal: el sonido solo va si lo pides. Si lo pediste, falta el banco de sonidos: igual que arriba |
| La computadora se pone lentísima | Es normal mientras hace el video. Pídele que use menos hilos o déjalo de noche |
| Cualquier otra cosa | Copia **todo** el mensaje de error y pégaselo a tu IA |

**Tres cuidados.** No le pases a la IA contraseñas ni datos de clientes. No subas al repo material de un cliente: `proyectos/<tu proyecto>/salida/` ya se queda solo en tu computador, el resto de la carpeta no. Y si usas el logo de otra marca, que sea con permiso.
