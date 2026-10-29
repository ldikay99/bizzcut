# Reel Studio - Visión del producto

Fecha: 2026-10-29 (decisión del dueño del producto). Este documento manda sobre el diseño de todo lo que se construya:
servidor, MCP, CLI, editor y motor. El estado de cada punto está en [ROADMAP.md](ROADMAP.md); la seguridad y el
multi-cliente en [MULTITENANT.md](MULTITENANT.md); cómo controla la IA el editor en [AI.md](AI.md).

## 1. Qué es

Una plataforma tan completa que el usuario no tenga que andar copiando los reels que ve en internet ni armando un
proyecto entero para cada video. La IA que el usuario traiga (por API key o un modelo como Claude) maneja la plataforma
y produce videos profesionales, o lo que el usuario pida.

## 2. Cualquier IA controla toda la plataforma

- Todo lo que se puede hacer en el editor se puede hacer por MCP / CLI / REST:
  - subir archivos, también grandes;
  - editar, cortar, posicionar;
  - efectos, y personalizar los efectos que ya existen de forma que se vean en el editor;
  - estilos, música, sonido, subtítulos, plantillas, versiones, exportar y descargar.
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
- **Para qué.** Revisar lo que funciona y convertirlo en plantillas, efectos, sonidos y guías mejores.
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
  - **Banco de sonidos del kit:** 62 de 68 sonidos vienen de librerías comerciales. No se incluyen; solo las ideas
    del motor de sonido, con los sonidos sintetizados de `studio/sfx.py` y los 6 CC0.
  - **Prompts de `awesome-opus5-5-videos`:** son de sus autores (la licencia MIT cubre la recopilación). Solo se
    indexan metadatos y enlaces.
  - **GSAP:** gratis para uso comercial pero no es código abierto. Va empaquetado local y anotado en
    THIRD_PARTY_NOTICES.md.
  - **Copias de marcas** (claude.ai, Google, VS Code, mascotas): solo para uso propio, nunca en las plantillas que
    se entregan.

## 8. Orden propuesto

1. Inventario de todo lo que hace el editor contra lo que hace la IA, y cubrir los faltantes, con pruebas de recetas
   reales.
2. Aislamiento y seguridad entre usuarios (sección 4).
3. Render de escenas en el servidor (sección 3).
4. La bóveda de ideas crece desde el registro de escenas (sección 6).
