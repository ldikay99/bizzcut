# Reel Studio - Visión del producto

Fecha: 2026-10-29 (decisión del dueño del producto). Este documento manda sobre el diseño de todo lo que se construya:
servidor, MCP, CLI, editor y motor. El estado de cada punto está en [ROADMAP.md](ROADMAP.md); la seguridad y el
multi-cliente en [MULTITENANT.md](MULTITENANT.md); cómo controla la IA el editor en [AI.md](AI.md).

## 1. Qué es

Una plataforma tan completa que el usuario no tenga que andar copiando los reels que ve en internet ni armando un
proyecto entero para cada video. La IA que el usuario traiga (por API key o un modelo como Claude) maneja la plataforma
y produce videos profesionales, o lo que el usuario pida.

**La plataforma no trae una IA propia.** Cada usuario conecta la suya (Claude u otro modelo, por API key, por su
cliente MCP o por la CLI). Nosotros ponemos el producto: herramientas, guías, catálogos y plantillas, entrenados para
que cualquier IA trabaje mejor con cada versión.

**"Plantilla" significa una forma de editar, no un archivo de alguien.** Por ejemplo, cómo se arma cierto tipo de reel,
qué ritmo y qué efectos lleva, o qué instrucciones (skills) le dio un editor a su IA para lograrlo. Aprender de esos
patrones es como se entrena cualquier modelo. Aquí entrenamos el producto, sin copiar el contenido de nadie.

**El idioma no importa (decisión del dueño, 2026-10-29).** La IA del usuario entiende cualquier idioma: la
plataforma no traduce ni adivina, presenta su catálogo y la IA elige.
- Todo el conocimiento interno (recetas, ideas, guías, skills, descripciones de herramientas) va en inglés, sin
  diccionarios ni intenciones en otros idiomas.
- El catálogo se navega: títulos y una descripción breve de cada receta e idea, por categoría. La IA abre las que
  sirven para lo que pide el usuario y puede combinar varias.
- El resultado sale en el idioma que pida el usuario (subtítulos, textos de escenas, transcripción): si quiere su
  video en ruso, lo tiene en ruso. Las fuentes y la transcripción deben cubrir cualquier alfabeto.
- Todas las fuentes libres disponibles (el catálogo completo de Google Fonts) se pueden elegir en el editor y por la
  IA, más las fuentes privadas que suba cada usuario. Todo el texto es UTF-8 de punta a punta: nombres, palabras,
  subtítulos, exportaciones, MCP, CLI.

## 2. Cualquier IA controla toda la plataforma

- Todo lo que se puede hacer en el editor se puede hacer por MCP / CLI / REST:
  - subir archivos, también grandes;
  - editar, cortar, posicionar;
  - efectos, y personalizar los efectos que ya existen de forma que se vean en el editor;
  - estilos, música, sonido, subtítulos, plantillas, versiones, exportar y descargar.
- Control parámetro por parámetro: cada ítem con todos sus parámetros, módulos, keyframes, animaciones, filas,
  estilos y presets, igual que en el inspector.
- **Efectos propios del usuario:** el usuario, o su IA, puede crear efectos y estilos nuevos y subirlos. Solo él
  los ve y los usa en sus proyectos; nunca se mezclan con el catálogo de otros usuarios.
- Si una función existe en la interfaz y no por MCP, es un faltante.
- Cada herramienta se explica sola (para qué sirve, cuándo usarla, errores que dicen cómo corregir), con guías y
  ejemplos, para que una IA sin entrenamiento previo la use bien a la primera.
- Se prueba con recetas reales de reels hechas solo por MCP, de punta a punta.

## 3. El usuario ve su trabajo y los resultados, nada interno

- El usuario ve su proyecto en el editor y los resultados (videos, exportaciones).
- Nunca ve HTML de escenas, plantillas, el runtime ni archivos internos.
- Por eso las escenas animadas (tomas de apoyo, motion graphics, pantallas de clase) se van a renderizar en el
  servidor, en trabajadores aislados: sin red y solo con archivos del propio usuario. El usuario recibe el clip como
  asset de su proyecto.
- El render local (CLI en la máquina de quien desarrolla) queda como herramienta interna. El render en el servidor se
  diseña bien antes de construirlo (seguridad, colas, CPU / GPU, costo): `docs/SCENES.md`.

## 4. Aislamiento: cada IA solo toca lo suyo

- Una IA conectada solo ve y cambia los proyectos de su usuario.
- Nunca la app, la configuración del servidor, otros usuarios, datos internos ni archivos del servidor.
- Es requisito antes de abrir a clientes externos: los pendientes de seguridad de ROADMAP 4.2 y MULTITENANT.md
  (identidad en toda la capa de servicios, sin rutas absolutas en las respuestas, eventos por proyecto, token
  obligatorio fuera de localhost, entorno limpio para el motor).

## 5. Proteger lo nuestro: se usa, no se copia

Cualquier IA puede usar las herramientas, pero nadie debe poder llevarse nuestras ideas, plantillas, skills ni el
runtime para clonar la plataforma. Por eso se entrega lo mínimo para cada tarea:

- **La lógica queda en el servidor.** Las herramientas que calculan (palabras, subtítulos, paleta, tiempos, búsqueda
  de ideas) devuelven resultados, nunca su código.
- **Plantillas sin código fuente.** Se entrega un catálogo con nombre, para qué sirve y parámetros. Cada escena se
  arma para un pedido concreto: un solo archivo minificado, con marca de agua única por pedido y aviso de licencia.
  La biblioteca, el runtime y las plantillas originales no se sirven nunca.
- **Guías y skills por tarea.** Se entregan solo las instrucciones del paso que se está haciendo; las completas
  viven en el repo privado y en el servidor.
- **Acceso controlado.** Tokens por cliente y por proyecto, límites de uso por token y un registro de cada pedido,
  para detectar a quien intente vaciar el catálogo.
- **La protección fuerte es el render en el servidor:** el cliente recibe solo el video terminado.

## 6. Bóveda de ideas: lo que la IA hace se queda con nosotros

- **Qué se guarda.** Todo lo que la IA hace internamente, como ideas y no como videos (ocuparían demasiado), sin
  límite de tiempo:
  - el pedido del usuario;
  - el brief;
  - las escenas que escribe;
  - los parámetros de las plantillas;
  - las secuencias de edición;
  - qué se conservó, qué se deshizo y qué se exportó.
- **Dónde y quién lo ve.** Separada de los datos de los usuarios, solo accesible para el dueño de la plataforma,
  nunca visible para otros clientes ni por MCP / REST.
- **Dónde se choca la IA (la señal más valiosa).** Se registra también:
  - herramientas que fallan y errores de validación;
  - reintentos;
  - lo que el usuario deshace o corrige después;
  - lo que la IA declara que no se puede hacer;
  - funciones que intenta usar y no existen.

  Eso dice qué construir, qué explicar mejor y qué parámetro falta.
- **Para qué.** Revisar lo que funciona y convertirlo en plantillas, efectos, sonidos y guías mejores.
- **Resumen semanal o mensual:** se toman las mejores ideas y los choques más repetidos y se implementan de a poco,
  para ir creciendo los catálogos (efectos, plantillas, sonidos, guías) con cada entrega.
- **Condiciones:**
  - consentimiento del usuario en los términos de uso (revisar con asesoría legal);
  - sin medios ni transcripciones;
  - datos personales removidos del texto libre (nombres, teléfonos, correos).
- **Punto de partida.** El primer paso es el registro de pedidos de las herramientas de escenas.

## 7. Materiales que se integran desde otros proyectos del dueño

- **Ya en el repo o en camino.** Del kit de `ai_challenge`, de `estudio-promo` y de la colección
  `awesome-opus5-5-videos`:
  - el formato de escena (HTML + GSAP, contrato propio, sin depender de HyperFrames ni de otras herramientas);
  - el motor de animación;
  - las reglas de render seguro;
  - las skills de tomas de apoyo y clases;
  - el sonido por eventos;
  - un índice de ideas.
- **Límites de licencia:**
  - **Sonidos:** el banco del kit (62 de 68 sonidos) se hizo con librerías compradas (Boom Library, Epic Stock
    Media; `kit/sonido/banco/ORIGEN.json`), igual que los paquetes de `/media/dikay/Archivos/Sounds` y
    `Samples & Pressets`. Usarlos para crear sonidos y meterlos en producciones propias es legal y normal. Lo que sus
    licencias prohíben es armar una librería con ellos o integrarlos en software que usan otros, aunque estén
    procesados, y usarlos para entrenar IA. Por eso:
    - el producto lleva un banco propio sintetizado desde cero (capas, resonancias, variaciones; que suene
      profesional, no robótico) más los sonidos CC0;
    - el código del motor de sonido del kit es del dueño y sí se integra;
    - cada usuario puede subir su paquete de sonidos privado, que solo usan sus proyectos. Ahí el dueño usa los que
      creó con sus librerías, sin que lleguen a otros usuarios.
  - **Ideas de `awesome-opus5-5-videos` (decisión del dueño, 2026-10-29):** las 703 se adaptaron y reescribieron desde
    cero como ideas propias de la plataforma (`knowledge/ideas/ideas.jsonl`): sin autores, enlaces ni menciones del
    origen, y sin frases copiadas (verificado con un control de secuencias de 6 palabras contra cada original). Los
    textos originales no entran al repo.
  - **GSAP:** gratis para uso comercial pero no es código abierto. Va empaquetado local y anotado en
    THIRD_PARTY_NOTICES.md.
  - **Copias de marcas** (claude.ai, Google, VS Code, mascotas): solo para uso propio, nunca en las plantillas que
    se entregan.

- **Sin créditos a nadie:** el repo, las ideas y todo lo construido es nuestro. No se nombra a autores, asistentes ni
  proveedores en código, documentos, UI ni commits. Solo se mantienen los avisos de licencia que la ley exige para las
  librerías de código y fuentes (THIRD_PARTY_NOTICES.md): son condición de uso, no créditos.
- **Calidad primero, sin riesgo legal ni de seguridad:** se busca la mejor calidad posible, pero todo lo que entra al
  producto es nuestro o de licencia libre, y nada expone datos de un usuario a otro.

- **Lo que cada usuario crea** (ideas, assets, presets, efectos, plantillas propias) se queda en su catálogo privado.
  Nosotros revisamos la bóveda y vamos integrando lo mejor al catálogo común, para que más usuarios tengan más ideas,
  diseños y reels profesionales.
- **Referencias:** el usuario le pasa a su IA un video, una URL o una imagen de referencia, y la plataforma le da
  todo para entenderla (estructura, ritmo, cortes, textos, paleta, composición, sonido) y adaptar la idea a la marca de
  quien la pide, sin reutilizar el material de la referencia. No solo reels: un equipo completo para cualquier idea.
- **Sin atarse a una IA ni a un plan:** la plataforma tiene que dar resultados profesionales y rápidos con cualquier
  IA y cualquier membresía (de 30 USD, de 100 USD o más). Las herramientas hacen el trabajo pesado; la IA decide.

## 8. Fases

El plan detallado, con lo que entrega cada fase y cuándo está terminada, está en [PHASES.md](PHASES.md) (en inglés,
porque lo leen los agentes de IA).
