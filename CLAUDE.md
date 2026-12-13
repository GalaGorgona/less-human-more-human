# Less Human, More Human

Herramienta de Gorgona Studio, creada por Gala Hidalgo. Licencia MIT.

Spec de la v0.1. Claude Code lee este archivo al empezar cada sesión: es la fuente de verdad del proyecto. Si algo del código contradice este documento, manda este documento.

---

## 1. Qué es

Una herramienta de línea de comandos que audita la accesibilidad de una web y genera un informe que una persona puede usar para actuar.

**La idea detrás del nombre:** menos tiempo humano en comprobaciones repetitivas, más criterio humano donde de verdad importa. La máquina detecta lo que sabe detectar. La herramienta ordena ese resultado con criterio de auditora y le dice a la persona qué tiene que revisar ella misma y cómo.

**Lo que la diferencia de un escáner:**
1. Agrupa los errores repetidos en hallazgos (29 imágenes sin alt son un hallazgo, no 29).
2. Detecta los errores de plantilla: si el mismo fallo aparece en todas las páginas, se arregla una vez.
3. Prioriza por impacto en la persona usuaria y por esfuerzo de corrección, para que un equipo con poco presupuesto sepa por dónde empezar.
4. Genera una lista de comprobaciones manuales adaptada a lo que ha encontrado en la web.
5. Explica cada hallazgo en lenguaje claro: qué es, a quién afecta y cómo se arregla.

**Para quién:** diseñadoras, desarrolladores y agencias que tienen que auditar o mantener una web y no tienen un equipo de accesibilidad.

---

## 2. Principios

- **Honestidad sobre los límites.** El informe dice siempre, en un lugar visible, que el análisis automático detecta solo una parte de los problemas y que el resto requiere revisión humana. Nunca muestra una "puntuación de cumplimiento" ni dice que una web "cumple WCAG".
- **Sin servicios externos.** Todo se ejecuta en local. No se envía ningún dato a ningún servidor ni a ninguna IA.
- **El informe es accesible.** El HTML que generamos cumple WCAG 2.2 AA. Es lo mínimo para una herramienta de accesibilidad.
- **Lenguaje claro.** Sin jerga innecesaria. Cada término técnico que aparezca se explica la primera vez.
- **Bilingüe desde la v0.1.** Todo el texto que ve la persona usuaria (informe, explicaciones de cada hallazgo, comprobaciones manuales, mensajes del terminal) existe en inglés y en español. Ningún texto va escrito directamente en el código: se guarda en archivos de idioma (`src/i18n/en.json` y `src/i18n/es.json`) con las mismas claves. Los criterios WCAG usan la traducción oficial al español cuando existe. Una prueba comprueba que los dos archivos tienen exactamente las mismas claves.
- **Pequeña y fiable antes que grande y frágil.** Cada función que entra tiene que funcionar siempre.

---

## 3. Alcance de la v0.1

**Entra:**
- Analizar una URL, una lista de URLs o una muestra representativa a partir del sitemap (apartado 5.1).
- Motor de reglas: axe-core, ejecutado en un navegador real (Playwright, Chromium).
- Agrupación, detección de errores de plantilla y priorización.
- Lista de comprobaciones manuales generada según lo detectado.
- Matriz de cobertura con los 55 criterios A y AA de WCAG 2.2 y un veredicto por criterio que la auditora completa en el propio informe (apartado 10.4).
- Detección de contenido de terceros, documentos enlazados y declaración de accesibilidad (apartado 7.10).
- Medición del peso de cada página.
- Informe en HTML accesible y en JSON.

**No entra (v0.2 o después):**
- Interfaz web o versión online.
- IA para redactar el informe.
- Análisis de PDF, documentos o apps nativas.
- Cálculo de emisiones de CO2.
- Rastreo completo de la web siguiendo enlaces (en la v0.1 solo sitemap, o el menú y el pie de la URL si no hay sitemap).
- Análisis de páginas que requieren iniciar sesión.
- Detectar el tipo de web (tienda, hotel, blog, corporativa, mixta) con schema.org, la plataforma, las URLs y los componentes, para proponer el camino crítico cuando no se indica `--critical` y priorizar los hallazgos de ese recorrido. Nunca para ocultar secciones del informe.
- Medir el consumo de energía de un análisis, para el caso de estudio.

---

## 4. Uso

```
npx less-human-more-human <url> [opciones]
```

### 4.1 Qué analiza

**Por defecto, la web completa (una muestra).** Al introducir una URL, la herramienta:
1. Busca el sitemap del dominio (`/sitemap.xml`, o el que indique `robots.txt`).
2. Selecciona una muestra representativa de hasta `--max-pages` páginas (apartado 5.1).
3. Incluye siempre la URL introducida, aunque sea una página interior.
4. Analiza todas las páginas de la muestra y devuelve un único informe de la web, con los hallazgos agrupados entre páginas.

Es el modo por defecto porque la agrupación, la detección de errores de plantilla y la priorización solo tienen sentido con varias páginas.

**Solo esa página, con `--page`.** Analiza únicamente la URL introducida, sin buscar el sitemap. Sirve para revisar una página concreta o para comprobar una corrección. En este modo el informe no muestra la detección de plantilla.

**Si no hay sitemap.** Analiza la URL introducida y las páginas enlazadas desde el menú principal y el pie de página de esa misma URL (sin seguir rastreando más allá), hasta `--max-pages`. El informe avisa de que no encontró sitemap y de cómo se eligieron las páginas. Si en el menú y el pie no hay enlaces utilizables (por ejemplo, porque la web no tiene un elemento `nav`), usa los enlaces del mismo dominio de toda la página de inicio, con el mismo límite, y lo avisa. **Un menú fuera de un landmark de navegación sale como hallazgo propio** (apartado 6.6).

**Antes de empezar,** la herramienta muestra en el terminal cuántas páginas va a analizar y el tiempo aproximado, y lo recalcula con lo que tardan las primeras páginas de verdad. Al terminar lista las páginas con el motivo de cada una, y el tiempo real frente al estimado.

| Opción | Qué hace | Por defecto |
|---|---|---|
| `--page` | Analiza solo la URL introducida | Desactivado (se analiza la web) |
| `--sitemap <url>` | Usa un sitemap concreto en lugar de buscarlo | Busca `/sitemap.xml` y `robots.txt` |
| `--urls <archivo>` | Lista de URLs elegidas a mano, una por línea; sustituye a la muestra automática. No se aplica `--max-pages`; con más de 50 URLs avisa del tiempo estimado | Ninguna |
| `--max-pages <n>` | Límite de páginas a analizar | 20 |
| `--critical <urls>` | Marca páginas del camino crítico (reserva, compra, contacto), separadas por comas y en orden | Ninguna |
| `--respect-robots` | Respeta las reglas `Disallow` de `robots.txt` al elegir páginas | Desactivado (se ignoran; el informe lo dice) |
| `--out <carpeta>` | Dónde guardar el informe | `./lhmh-report` |
| `--lang <es\|en>` | Idioma del informe y de los mensajes del terminal | El idioma del sistema si es español; si no, inglés |
| `--viewport <mobile\|desktop\|both>` | Tamaño de pantalla del análisis | `both` |
| `--auditor <nombre>` | Nombre de quien firma la auditoría; sale en la cabecera del resumen para cliente revisado, y solo ahí. Sin la opción, no sale | Ninguno |
| `--depth <quick\|full>` | `quick`: solo comprobaciones esenciales y recorrido con Tab solo en inicio y camino crítico (apartado 8.3) | `full` |


---

## 5. Arquitectura

- **Lenguaje:** Node.js (versión LTS), JavaScript con módulos ES.
- **Dependencias principales:** `playwright`, `@axe-core/playwright`, un parser de XML para el sitemap. Nada más sin una razón clara.
- **Flujo:**
  1. Obtener la lista de URLs.
  2. Para cada URL y cada viewport: cargar la página, esperar a que termine de cargar, cerrar o ignorar el banner de cookies si bloquea el contenido (y registrar que lo hacía), ejecutar axe-core con las reglas de WCAG 2.0, 2.1 y 2.2 A y AA, registrar el peso de la página y detectar los componentes presentes (formularios, vídeo, carruseles, modales, etc.).
  3. Normalizar los resultados en hallazgos.
  4. Agrupar, detectar plantilla y priorizar.
  5. Generar la lista de comprobaciones manuales.
  6. Escribir `report.html` y `report.json`.
- **Estructura de carpetas sugerida:** `src/cli`, `src/scan`, `src/analyze` (agrupación y prioridad), `src/manual` (comprobaciones manuales), `src/report` (plantillas), `test/`.

### Viewports del análisis

| Viewport | Tamaño | Emulación |
|---|---|---|
| `mobile` | 390×844 px, factor de píxeles 3 | `isMobile` y `hasTouch` activados, y user-agent de Chrome en Android construido con la versión real de Chromium, para que las webs sirvan su versión móvil |
| `desktop` | 1366×768 px | Sin emulación táctil |

Cada página se analiza con cada viewport pedido. No se usa un user-agent con una versión inventada: algunos servidores (por ejemplo w3.org) devuelven 403.

### 5.1 Selección de la muestra

Basada en la metodología WCAG-EM del W3C. Analizar las 20 primeras URLs del sitemap no es representativo: suelen ser páginas del mismo tipo. La muestra se construye así, hasta llegar a `--max-pages`:
1. La página de inicio.
2. Las páginas del camino crítico (`--critical`), siempre incluidas.
3. Una página por cada tipo de plantilla detectado. En la v0.1 el tipo se deduce solo del patrón de la URL: el primer segmento cuando hay al menos dos niveles (`/blog/*`, `/habitaciones/*`, `/producto/*`). Las páginas de un solo nivel (`/contacto`, `/nosotros`) cuentan como "páginas sueltas". Para poder detectar plantillas de un tipo de página (apartado 6.3), cada tipo se completa hasta 3 páginas cuando hay candidatas (solo tipos con al menos 3), antes de pasar al azar; esas páginas extra no pueden pasar de la mitad de `--max-pages`, y los archivos de etiquetas y categorías y las páginas sueltas se quedan en una. Con URLs planas (todo en la raíz) casi todo saldrá como "páginas sueltas"; la herramienta avisa cuando las "páginas sueltas" son el grupo más grande de la web. La huella de la estructura del HTML para distinguir plantillas queda para la v0.2.
4. Páginas obligatorias si existen: contacto, aviso legal, declaración de accesibilidad, búsqueda (se buscan por patrones en español, inglés, catalán e italiano) y 404 (se pide una URL inventada del mismo dominio).
5. El resto, elegidas al azar entre las que quedan, con una semilla fija para que el análisis se pueda repetir. Los archivos de etiquetas y categorías (`tag`, `category`, `autor` y similares) pesan menos en el azar (un cuarto) para preferir páginas de contenido.

La URL introducida y las del camino crítico entran siempre, aunque superen `--max-pages`.

Reglas de la muestra:
- **Páginas obligatorias que faltan:** si no se encuentra una (contacto, legal con avisos de cookies o privacidad, accesibilidad, búsqueda), el terminal y el informe lo avisan siempre. La falta de una página de declaración de accesibilidad se conecta con el apartado 7.10 ("Lo que no se ha auditado"). Las páginas obligatorias que existen pero no caben por `--max-pages` también se avisan y se listan (no se confunden con las que faltan).
- **Camino crítico:** las páginas de `--critical` se guardan en el JSON en el orden dado (`sample.process`, y `processStep` en cada página) para presentarlas como un proceso (apartado 5.2).
- **Normalización:** antes de elegir, las URLs se normalizan (barra final, http y https, `www.`, parámetros de seguimiento como `utm_*` o `fbclid`, anclas). Si una URL redirige a otra que ya está en la muestra, no cuenta dos veces.
- **Filtro:** solo páginas HTML del mismo dominio. Los PDF y otros documentos no se analizan; se guardan en una lista aparte (apartado 7.10).
- **Webs multilingües:** si las URLs llevan prefijo de idioma (`/es/`, `/en/`), la muestra se construye sobre el idioma de la URL introducida y de los demás entra solo la página de inicio. Las páginas de otros idiomas solo entran si no tienen equivalente en el idioma principal. Dos páginas son la misma plantilla si el sitemap las enlaza con `hreflang` o si coinciden al quitar el prefijo. Sin `hreflang`, `/es/habitaciones/x` y `/en/rooms/x` cuentan como tipos distintos y el informe lo avisa.
- **Respeto a la web analizada:** nunca se envía un formulario de una web real, ni siquiera con datos de prueba; como mucho 2 páginas a la vez, tiempo máximo por página y, si una página falla, se registra y se sigue.
- **`robots.txt`:** por defecto se lee solo para encontrar el sitemap y no se aplican las reglas `Disallow`, porque la herramienta se usa sobre webs que la persona tiene permiso para auditar. Con `--respect-robots` se respetan. El informe dice cuál de los dos modos se usó.

El informe lista qué páginas forman la muestra y por qué entró cada una.

### 5.2 Procesos completos y estados

Un proceso (reservar, comprar, enviar un formulario) solo es accesible si lo es de principio a fin. axe-core solo analiza el estado de la página al cargar: no ve un menú abierto, un modal ni los mensajes de error de un formulario.

En la v0.1:
- Las páginas de cada proceso se pasan con `--critical` en orden y el informe las presenta como un proceso.
- Los estados que no se ven al cargar se cubren con comprobaciones manuales (apartado 8).
- El informe lo dice expresamente en la metodología.

En la v0.2: guiones de pasos (abrir menú, enviar formulario vacío, abrir modal) para analizar también esos estados de forma automática.

---

## 6. Modelo de prioridad

Esta es la parte que convierte el escáner en criterio. Cada hallazgo tiene tres atributos.

### 6.1 Impacto (a quién bloquea y cuánto)

| Nivel | Significa | Ejemplos |
|---|---|---|
| **Bloqueante** | Una persona no puede completar una tarea | Botón sin nombre, campo de formulario sin etiqueta, trampa de teclado, enlace que no se puede activar con teclado |
| **Grave** | Puede completarla, pero con mucha dificultad | Contraste insuficiente en texto, foco invisible, encabezados desordenados, idioma de la página sin declarar |
| **Moderado** | Molesta o confunde, pero no impide | Enlaces con texto genérico, un fragmento en otro idioma sin marcar |
| **Menor** | Mejora recomendable | Landmarks duplicados sin nombre |

Se parte del impacto que asigna axe-core (critical → Bloqueante, serious → Grave, moderate → Moderado, minor → Menor) y se ajusta con estas reglas:
- Si el hallazgo está en una página del camino crítico (`--critical`), en un formulario o en la navegación principal, sube un nivel.
- **Ser plantilla no sube el nivel.** El alcance ya cuenta en la puntuación (apartado 6.5, factor ×3 o ×2); subir también el nivel lo contaría dos veces.
- **Como máximo un nivel, y las subidas llegan como mucho a Grave.** Solo es Bloqueante lo que lo es por su regla (base de axe o tabla de excepciones). Una subida que no cambia el nivel no se anota; si cambia, el informe anota cuáles se cumplieron.
- "Formulario": el elemento está dentro de un `form` o es un control de formulario. "Navegación principal": está dentro de `nav`, `[role=navigation]` o `header`, y no dentro de `footer`. Se marcan al escanear.

**Excepciones por regla** (cuando el impacto de axe no refleja el efecto real; criterio de la auditora, en `src/analyze/impact.js`). La excepción sustituye al impacto de axe y después se aplican las subidas:

| Regla | Nivel | Motivo |
|---|---|---|
| `html-has-lang` | Grave | axe ya dice serious; queda escrito por si cambia |
| `link-name` | Bloqueante | Un enlace sin nombre bloquea igual que un botón sin nombre |
| `image-alt` | Grave | Una imagen informativa sin alt dificulta pero rara vez impide; los enlaces y botones con imagen los cubren `link-name` y `button-name` |
| `meta-viewport` | Grave | Bloquear el zoom impide leer a baja visión |
| `target-size` | Moderado | El criterio 2.5.8 tiene muchas excepciones y axe lo detecta en parte |

### 6.2 Esfuerzo (quién lo arregla y cuánto cuesta)

| Tipo | Quién lo arregla | Ejemplos |
|---|---|---|
| **Contenido** | Quien edita la web, sin programar | Textos alternativos, texto de enlaces, títulos de página |
| **Estilo** | Cambio de CSS | Contraste, foco visible, tamaño de objetivos táctiles |
| **Estructura** | Cambio de HTML | Encabezados, etiquetas de formulario, landmarks, idioma |
| **Interacción** | Desarrollo en JavaScript | Modales, menús desplegables, carruseles, componentes a medida |

### 6.3 Alcance

Sirve para detectar los fallos que vienen de un elemento compartido (cabecera, menú, pie, plantilla de ficha o de artículo): se corrigen una vez y quedan corregidos en todas las páginas que lo usan.

- **Plantilla global:** el mismo fallo, en el mismo componente, aparece en el 80% o más de todas las páginas analizadas. Suele estar en la cabecera, el menú o el pie.
- **Plantilla de un tipo de página:** aparece en el 80% o más de las páginas de un mismo tipo (los tipos se deducen al elegir la muestra, apartado 5.1). Por ejemplo, en todas las fichas de habitación, aunque no salga en la home.
- **Repetido:** aparece en varias páginas sin llegar a ninguno de los dos umbrales.
- **Puntual:** solo en una página.

Reglas:
- Hacen falta al menos 3 páginas (del total o del tipo) para hablar de plantilla. Con menos, se considera "repetido".
- El umbral es del 80% y no del 100% porque algunas páginas pueden usar una variante del componente o no haber cargado bien.
- En el informe se presenta como "arreglarlo una vez corrige N páginas" e indica qué tipo de página o componente es.

Para detectar el mismo componente se compara la regla de axe y un selector normalizado (sin posiciones `:nth-child`, IDs generados ni clases con hash).

**Qué es un hallazgo agrupado:** cada componente que es plantilla (global o de un tipo) es un hallazgo propio, porque se arregla en un solo sitio. Todo lo demás de una misma regla (repetido y puntual) se junta en un único hallazgo por regla: 29 imágenes de contenido sin alt son un hallazgo, y el logo de la cabecera sin alt es otro, que corrige todas las páginas a la vez. Los elementos que están en un formulario o en la navegación principal también son un hallazgo propio dentro de su regla, para que la subida de nivel (apartado 6.1) afecte solo a ellos y no a los elementos de contenido de la misma regla. Si el hallazgo de una regla de Contenido es de plantilla (global o de un tipo), su esfuerzo pasa a Estructura, porque se arregla tocando la plantilla y no editando contenido.

Con `--page` no hay detección de plantilla y el alcance no se calcula.

La tabla de esfuerzo por regla está en `src/analyze/effort.js` (las 70 reglas de axe con nuestras etiquetas; una prueba comprueba que ninguna queda sin clasificar). Por ejemplo, `p-as-heading` es Contenido, `color-contrast` es Estilo, `label` es Estructura y `nested-interactive` es Interacción.

### 6.6 Hallazgos propios

Además de las reglas de axe, la herramienta tiene comprobaciones propias que entran en el mismo flujo (agrupación, alcance, impacto, esfuerzo, prioridad). Se identifican con el prefijo `lhmh-` y llevan `own: true`. Las comprobaciones propias que salen de los indicios asistidos (apartado 8.3) también son hallazgos propios, pero solo cuando el indicio es fuerte y repetido: aparece en la mitad o más de las páginas recorridas con Tab. Si no, se quedan como indicio dentro de su comprobación. Son borradores de explicación pendientes de revisión, con impacto Grave, y se asocian como **Posible fallo** a sus criterios:
  - `lhmh-skip-link-broken`: el enlace de salto no funciona (2.4.1). Esfuerzo: Estructura.
  - `lhmh-focus-invisible`: el foco no se ve (2.4.7). Esfuerzo: Estilo.
  - `lhmh-focus-offscreen`: el foco pasa a elementos fuera de la pantalla (2.4.7 y 2.4.11). Esfuerzo: Interacción.

La v0.1 tiene además esta, que detecta el DOM:

- **`lhmh-menu-outside-nav`: menú fuera de un landmark de navegación.** Se detecta un grupo de enlaces con aspecto de menú (al menos 3 elementos que son casi todo enlaces, en una lista o un contenedor) que no está dentro de `nav` ni de `[role=navigation]`, y que está en la cabecera o tiene un nombre de clase o id de menú o navegación. No cuenta como menú una lista de paginación, de migas de pan, de redes sociales, de pestañas ni de artículos relacionados. Solo salta cuando hay un grupo así: que una web no tenga ningún `nav` no basta.
  - **Criterio:** propio. No confirma ningún criterio WCAG. Se asocia como **Posible fallo** a 1.3.1 y, solo si además la página no tiene enlace de salto ni landmarks (`main`, `nav`), también a 2.4.1.
  - **Impacto:** Moderado. **Esfuerzo:** Estructura. Se agrupa y se prioriza como cualquier otro hallazgo.

### 6.4 Orden en el informe

1. Bloqueantes, y dentro de ellos primero los de plantilla (global, luego de tipo) y los de menor esfuerzo.
2. Graves, con el mismo criterio.
3. Moderados y menores (moderados primero), con el mismo criterio.

A igualdad, gana el que afecta a más páginas.

El informe abre con una sección de **"Por dónde empezar"**: las cinco entradas con mejor relación entre impacto y esfuerzo. Es la respuesta para un equipo con poco presupuesto. Los hallazgos de plantilla de la misma regla y la misma plantilla (mismo alcance y mismo tipo de página, como `a[rel=prev]` y `a[rel=next]` en las fichas de un portfolio) forman una sola entrada, porque se arreglan a la vez; la entrada toma la mayor puntuación de sus hallazgos y suma sus páginas y elementos. En el listado completo siguen separados.

### 6.5 Puntuación de "Por dónde empezar"

```
puntuación = peso del impacto × factor de alcance ÷ coste del esfuerzo
```

| Impacto | Peso | Alcance | Factor | Esfuerzo | Coste |
|---|---|---|---|---|---|
| Bloqueante | 8 | Plantilla global | ×3 | Contenido | 1 |
| Grave | 4 | Plantilla de un tipo | ×2 | Estilo | 2 |
| Moderado | 2 | Repetido | ×1,5 | Estructura | 3 |
| Menor | 1 | Puntual | ×1 | Interacción | 5 |

Gana la puntuación más alta; a igualdad, el mayor impacto, luego el que afecta a más páginas y luego el nombre de la regla. Los pesos están en `src/analyze/weights.js`. Es una ayuda para ordenar, no una medida de cumplimiento: no se muestra como nota.

---

## 7. Qué auditamos

Referencia: WCAG 2.2, niveles A y AA (55 criterios). Es también la base web de EN 301 549 v4.1.1, la norma europea publicada en septiembre de 2026 que sirve de referencia para la EAA. Ojo: cumplir WCAG 2.2 AA no equivale a cumplir EN 301 549 entera, que tiene requisitos adicionales. El informe nunca dice "cumple EN 301 549" ni "cumple la EAA".

Los apartados 7.1 a 7.7 son la base de la priorización. El apartado 7.9 completa la cobertura hasta los 55 criterios.

La columna "Auto" indica si axe-core lo detecta de forma fiable (Sí), en parte (Parcial) o si requiere revisión humana (No). Lo que no es automático alimenta la lista de comprobaciones manuales.

Nota: el criterio 4.1.1 (Procesamiento) está obsoleto en WCAG 2.2. No se reporta.

### 7.1 Navegación y teclado

| Criterio | Qué comprobar | Auto |
|---|---|---|
| 2.1.1 Teclado | Todo lo interactivo funciona con teclado | No |
| 2.1.2 Sin trampas de teclado | Se puede entrar y salir de cada componente | No |
| 2.4.1 Evitar bloques | Enlace para saltar al contenido o landmarks | Parcial |
| 2.4.2 Título de página | Cada página tiene un título único y descriptivo | Parcial |
| 2.4.3 Orden del foco | El foco sigue un orden lógico | No |
| 2.4.7 Foco visible | Siempre se ve dónde está el foco | No |
| 2.4.11 Foco no oculto (2.2) | El foco no queda tapado por cabeceras fijas o banners | No |
| 3.2.1 Al recibir el foco | El foco no provoca cambios inesperados | No |
| 3.2.3 Navegación coherente | El menú está en el mismo orden en todas las páginas | No |

### 7.2 Contraste y color

| Criterio | Qué comprobar | Auto |
|---|---|---|
| 1.4.3 Contraste mínimo | 4,5:1 en texto normal, 3:1 en texto grande | Parcial (falla con texto sobre imágenes o degradados) |
| 1.4.11 Contraste no textual | 3:1 en bordes de campos, iconos con función, indicador de foco | No |
| 1.4.1 Uso del color | El color no es la única forma de transmitir información (enlaces, errores, estados) | No |

### 7.3 Estructura y jerarquía

| Criterio | Qué comprobar | Auto |
|---|---|---|
| 1.3.1 Información y relaciones | Encabezados, listas, tablas y landmarks con el marcado correcto | Parcial |
| 1.3.2 Secuencia con significado | El orden de lectura tiene sentido | No |
| 2.4.6 Encabezados y etiquetas | Los encabezados describen su contenido | No |
| 3.1.1 Idioma de la página | Atributo `lang` correcto | Sí |
| 3.1.2 Idioma de las partes | Fragmentos en otro idioma marcados | No |

### 7.4 Imágenes y multimedia

| Criterio | Qué comprobar | Auto |
|---|---|---|
| 1.1.1 Contenido no textual | Imágenes con alternativa; decorativas con `alt=""` | Parcial (detecta que falta, no si es buena) |
| 1.2.2 Subtítulos | Vídeos con subtítulos | No |
| 1.4.2 Control del audio | El audio automático se puede parar | No |
| 2.2.2 Pausar, detener, ocultar | Carruseles y vídeos automáticos se pueden pausar | No |

### 7.5 Enlaces y botones

| Criterio | Qué comprobar | Auto |
|---|---|---|
| 2.4.4 Propósito de los enlaces | Se entiende adónde lleva cada enlace (nada de "pincha aquí" sueltos) | Parcial |
| 4.1.2 Nombre, función, valor | Botones, enlaces y controles tienen nombre accesible | Sí |
| 2.5.3 Etiqueta en el nombre | El nombre accesible incluye el texto visible | Parcial |
| 2.5.8 Tamaño del objetivo (2.2) | Objetivos táctiles de al menos 24×24 px o con espacio suficiente | Parcial |

### 7.6 Formularios

Son el punto donde más conversión se pierde: reservas, compras, contacto.

| Criterio | Qué comprobar | Auto |
|---|---|---|
| 3.3.2 Etiquetas o instrucciones | Cada campo tiene etiqueta visible y asociada | Parcial |
| 1.3.5 Propósito de los campos | `autocomplete` en datos personales | Parcial |
| 3.3.1 Identificación de errores | Los errores se indican en texto, no solo con color | No |
| 3.3.3 Sugerencias ante errores | El mensaje explica cómo corregirlo | No |
| 3.3.7 Entrada redundante (2.2) | No se piden dos veces los mismos datos | No |
| 3.3.8 Autenticación accesible (2.2) | Sin captchas cognitivos sin alternativa; se puede pegar la contraseña | No |
| 4.1.3 Mensajes de estado | Confirmaciones y errores se anuncian al lector de pantalla | No |

### 7.7 Adaptabilidad y movimiento

| Criterio | Qué comprobar | Auto |
|---|---|---|
| 1.4.4 Cambio de tamaño del texto | Al 200% no se pierde contenido | No |
| 1.4.10 Reflujo | A 320 px de ancho no hay scroll horizontal | No |
| 1.4.12 Espaciado del texto | Al aumentar interlineado y espaciado no se corta texto | No |
| 1.3.4 Orientación | Funciona en vertical y horizontal | No |
| 2.2.1 Tiempo ajustable | Las sesiones con tiempo límite avisan y se pueden ampliar | No |
| 2.5.7 Movimientos de arrastre (2.2) | Los sliders (precio, fechas) tienen alternativa sin arrastrar | No |

### 7.8 Más allá de WCAG (criterio propio)

No son incumplimientos normativos y el informe los presenta como recomendaciones, separados del resto. Es la parte que ningún escáner cubre:
- **Significado del color e iconos:** colores o iconos que inducen a una lectura equivocada (un icono de alerta junto a un resultado positivo, rojo para algo que no es un error).
- **Carga cognitiva:** pasos innecesarios, instrucciones largas, demasiadas opciones en un mismo punto.
- **Banner de cookies:** si bloquea el contenido, si atrapa el foco o si se puede cerrar con teclado.
- **Movimiento:** si la web respeta `prefers-reduced-motion`.
- **Modo de alto contraste:** si la web sigue siendo usable con los colores forzados del sistema (modo de contraste de Windows); que no desaparezcan iconos, bordes de campos ni el foco.
- **Overlays y barras de accesibilidad:** la herramienta detecta overlays (UserWay, accessiBe, AudioEye, EqualWeb) por sus scripts y plugins de tipo "accessibility toolbar" por sus elementos. Los señala aquí con un texto neutro: no sustituyen las correcciones en la página y algunos pueden interferir con los lectores de pantalla o con los ajustes que la persona ya usa; hay que comprobar la página sin ellos y con un lector de pantalla. No es un incumplimiento. Está en el JSON (`beyond.overlays`).
- **Meta viewport ausente (idea para después de la v0.1):** si una página no tiene `<meta name="viewport">`, el móvil la muestra como un escritorio reducido (ancho de layout de 980 px), lo que afecta al reflujo y al zoom en móvil. La herramienta debería detectarlo y señalarlo como recomendación. Comprobado en la fase 1: sin ese meta, una página con `@media (max-width:600px)` no aplica sus reglas móviles en el viewport móvil.

### 7.9 Resto de criterios A y AA

Completan la cobertura. Casi todos son manuales y muchos solo aplican si existe el componente; si no se detecta, la matriz los marca como "No aplica (pendiente de confirmar)".

| Criterio | Qué comprobar | Auto |
|---|---|---|
| 1.2.1 Solo audio y solo vídeo | Transcripción o alternativa para audio o vídeo sin sonido | No |
| 1.2.3 Audiodescripción o alternativa (A) | Alternativa a la información visual del vídeo | No |
| 1.2.4 Subtítulos en directo | Subtítulos en emisiones en directo | No |
| 1.2.5 Audiodescripción (AA) | Audiodescripción en vídeos pregrabados con información visual relevante | No |
| 1.3.3 Características sensoriales | Las instrucciones no dependen solo de forma, posición o sonido ("pulsa el botón de la derecha") | No |
| 1.4.5 Imágenes de texto | No se usa texto dentro de imágenes cuando podría ser texto real | No |
| 1.4.13 Contenido al pasar el cursor o al recibir el foco | Tooltips y submenús se pueden cerrar con Escape, se puede pasar el cursor por encima y no desaparecen solos | No |
| 2.1.4 Atajos de una tecla | Los atajos de un solo carácter se pueden desactivar o reasignar | No |
| 2.3.1 Tres destellos | Nada parpadea más de tres veces por segundo | No |
| 2.4.5 Múltiples vías | Hay más de una forma de llegar a cada página (menú, búsqueda, mapa del sitio) | No |
| 2.5.1 Gestos del puntero | Los gestos multipunto o de trazado tienen alternativa con un solo toque | No |
| 2.5.2 Cancelación del puntero | Las acciones se ejecutan al soltar, no al pulsar | No |
| 2.5.4 Activación por movimiento | Lo que se activa agitando o inclinando el móvil tiene alternativa | No |
| 3.2.2 Al introducir datos | Cambiar un campo no envía el formulario ni cambia de página sin avisar | No |
| 3.2.4 Identificación coherente | Los mismos componentes se llaman igual en todas las páginas | No |
| 3.2.6 Ayuda coherente (2.2) | Los mecanismos de ayuda (contacto, chat, FAQ) están en el mismo sitio en todas las páginas | No |
| 3.3.4 Prevención de errores (legales, financieros, datos) | En reservas, pagos y contratos se puede revisar, corregir o cancelar antes de confirmar | No |

### 7.10 Lo que la herramienta detecta pero no audita

Se lista en el informe para que nadie lo dé por revisado:
- **Contenido de terceros (`src/scan/thirdParties.js`, lista editable de proveedores):** motores de reserva, pasarelas de pago, chats, mapas, widgets de reseñas. Se detectan por iframes y scripts de dominios externos. El informe avisa de que forman parte de la experiencia del usuario y de que su accesibilidad también cuenta, aunque la corrección dependa del proveedor.
- **Documentos enlazados:** PDF, Word y otros. Se listan con su página de origen.
- **Declaración de accesibilidad:** si hay un enlace a una página de accesibilidad (por texto o URL) y si incluye una forma de contacto para comunicar problemas. Se informa de si existe, no de si su contenido es correcto. Si al elegir la muestra no se encontró ninguna página de accesibilidad entre las URLs (apartado 5.1), se indica aquí.

---

## 8. Comprobaciones manuales

La herramienta genera una lista con casillas. Unas se incluyen siempre y otras solo si se detecta el componente. Cada comprobación lleva: qué hacer, qué tiene que pasar, qué criterio comprueba y una checklist desplegable con los pasos (`manual.<id>.steps` en los archivos de idioma). No se estiman tiempos en ningún sitio (informe, terminal ni JSON): dependen de quien audita.

### 8.1 Siempre

**Navegación con teclado (en las páginas principales y en el camino crítico):**
1. Recorrer la página con Tab y Mayús+Tab de principio a fin.
2. El primer Tab muestra un enlace para saltar al contenido, y funciona.
3. El foco se ve siempre, con contraste suficiente, y nunca queda tapado por una cabecera fija o un banner.
4. El orden del foco sigue el orden visual y de lectura.
5. Todo lo que se puede pulsar con el ratón se puede activar con Intro o Espacio.
6. Los menús desplegables se abren y se cierran con teclado y se recorren con Tab o con las flechas.
7. Escape cierra menús, modales y desplegables, y el foco vuelve al elemento que los abrió.
8. No hay trampas: se puede salir de cada componente (mapas, vídeos, widgets de terceros).
9. Ningún elemento cambia de página o de contexto solo con recibir el foco.

**Zoom y reflujo:**
10. Zoom del navegador al 200%: no se pierde contenido ni se solapan textos.
11. Ventana a 320 px de ancho (o zoom al 400%): no hay scroll horizontal y el menú sigue siendo usable.
12. Aplicar espaciado de texto aumentado (bookmarklet de text spacing): no se corta texto.

**Contenido:**
13. Revisar una muestra de textos alternativos: describen la función de la imagen y no repiten el texto de al lado.
14. Leer la lista de enlaces fuera de contexto (con el rotor del lector de pantalla o una extensión): cada uno se entiende solo.
15. Revisar el esquema de encabezados (con una extensión): cuenta la estructura de la página.
16. Buscar información transmitida solo con color.

**Lector de pantalla (en el camino crítico):**
17. Con NVDA y Chrome o Firefox (Windows), recorrer el camino crítico: el contenido se anuncia en un orden lógico, los controles tienen nombre y función, y los cambios (errores, confirmaciones, contenido cargado) se anuncian.
18. Con VoiceOver y Safari en iPhone, repetir el camino crítico en móvil.

**Móvil:**
19. En un móvil real, completar el camino crítico: objetivos táctiles cómodos, sin gestos obligatorios, funciona en horizontal.

**Pantalla y movimiento:**
20. Activar el modo de contraste de Windows (colores forzados): siguen viéndose iconos, bordes de campos y foco.
21. Activar "reducir movimiento" en el sistema: las animaciones se reducen o desaparecen.
22. Pasar el cursor y el foco por tooltips y submenús: se pueden cerrar con Escape y no desaparecen al mover el cursor hacia ellos.

**Coherencia:**
23. Comparar dos o tres páginas: el menú, los nombres de los componentes y la ayuda (contacto, chat) están en el mismo sitio y se llaman igual.

### 8.2 Si se detecta

| Componente detectado | Comprobación |
|---|---|
| Formulario | Enviarlo vacío y con datos erróneos: los errores se entienden, se anuncian, están junto al campo y dicen cómo corregirlo. El foco va al primer error o a un resumen. |
| Modal o diálogo | Al abrir, el foco entra en el modal; no se puede tabular por detrás; Escape lo cierra; el foco vuelve al botón que lo abrió. |
| Carrusel o slider | Se puede pausar; las flechas tienen nombre; funciona con teclado; si se mueve arrastrando, hay otra forma de moverlo (criterio 2.5.7). |
| Vídeo | Tiene subtítulos; no se reproduce solo con sonido; tiene controles accesibles. |
| Audio automático | Se puede parar en los primeros segundos. |
| Selector de fechas o rango | Se puede usar con teclado y existe alternativa sin arrastrar. |
| Mapa o iframe de terceros | No atrapa el foco; tiene título; hay una alternativa en texto (dirección); si el mapa se mueve arrastrando, hay botones para moverlo y hacer zoom (criterio 2.5.7). |
| Banner de cookies | Se puede aceptar y rechazar con teclado; no tapa el foco; no impide leer la página con lector de pantalla. |
| Tiempo límite (sesión de reserva o pago) | Avisa antes de caducar y permite ampliar el tiempo. |
| Proceso de reserva, compra o pago | Antes de confirmar se puede revisar, corregir y cancelar. Los datos ya introducidos no se piden otra vez. |
| Atajos de teclado | Si hay atajos de una sola tecla, se pueden desactivar. |
| Contenido de terceros | Repetir la navegación con teclado dentro del motor de reserva, la pasarela de pago o el chat. |
| Contenido en otro idioma | Está marcado con `lang`. |
| Inicio de sesión o captcha | Hay una alternativa al captcha visual y se puede pegar la contraseña. |
| Animaciones | Se reducen con `prefers-reduced-motion`. |

Cómo detectar cada componente: por roles y etiquetas (`form`, `dialog`, `[aria-modal]`, `video`, `audio`, `iframe`, `input[type=date]`, `[role=slider]`) y por patrones frecuentes (clases de carrusel conocidas, banners de las plataformas de cookies más comunes). Detalles (`src/scan/components.js`):
- **Formularios:** también grupos de campos con botón de enviar sin elemento `form`. Un buscador solo no cuenta.
- **Modales:** también los botones que los abren (`aria-haspopup="dialog"`, `data-toggle="modal"`, `data-bs-toggle="modal"` y similares).
- **Vídeo:** el vídeo de fondo (autoplay, en bucle o sin sonido, sin controles) se detecta aparte, para la comprobación de pausar (2.2.2). El audio o vídeo que se inicia solo con sonido también.
- **Banner de cookies:** de las plataformas más comunes, o propio, por señales genéricas: un elemento fijo, pegajoso o encima del contenido (o un diálogo) con texto sobre cookies, consentimiento o privacidad y botones de aceptar, rechazar o configurar, con los patrones de texto en español, inglés, catalán e italiano. De cada banner se registra si tapa contenido (el 25% de la pantalla o más), si es lo primero en el orden de tabulación y si se puede cerrar con teclado (se prueba pulsando Tab hasta él y Intro en un botón de aceptar o rechazar). Si no se encuentra ninguno, el terminal y el JSON (`cookieBanner.found: false`) avisan de que no se encontró o no se pudo reconocer, y la comprobación pasa a "Comprueba si existe".
- **Pago:** iframes y scripts de Stripe, PayPal, Redsys y similares, y campos `autocomplete="cc-*"`.
- **Animaciones:** se buscan `@keyframes`, animaciones en marcha y reglas `prefers-reduced-motion`. Las hojas de estilo de otros dominios no se pueden leer, y el informe avisa de que esa comprobación puede estar incompleta.
- **Otro idioma:** la comprobación completa sale en webs multilingües o con selector de idioma, no por la presencia de atributos `lang`. Sin esa señal pasa a "Comprueba si existe", porque el contenido mezclado sin selector es habitual: por eso el criterio 3.1.2 nunca sale como "No aplica", siempre "Pendiente".
- **Atajos de una tecla:** no se detectan (`accesskey` no es lo que pide el criterio 2.1.4). Van siempre a "Comprueba si existe".
- **Tiempo límite y proceso de reserva, compra o pago:** se detectan por señales poco fiables (texto de sesión que caduca, `meta refresh`, páginas de `--critical`, pagos). Con señal, la comprobación entra completa; sin señal, va a "Comprueba si existe".

### 8.3 Comprobaciones asistidas

**Regla general:** la herramienta reúne pruebas y señala indicios; nunca marca "Cumple". Cada comprobación asistida dice **"Indicios de fallo"**, **"Sin indicios, confirma tú"** o **"No se pudo comprobar"**, con las pruebas a la vista (elementos, capturas, listas). Que no haya indicios no significa que no haya fallo.

1. **Ventana estrecha (320 px)** (1.4.10): viewport de 320×568 en todas las páginas de la muestra; indicios si hay scroll horizontal. Lista los elementos más externos que se salen (salvo tablas, imágenes, vídeo, iframes, canvas, `pre` y svg) y guarda una captura con ellos marcados.
2. **Recorrido con Tab** (solo escritorio en la v0.1): página de inicio, camino crítico y una página por tipo de plantilla, hasta 200 pulsaciones. Detecta:
   - **Trampa de teclado** (2.1.2): un ciclo repetido de hasta 12 elementos al menos 3 vueltas (los ciclos de un modal no cuentan).
   - **Foco invisible** (2.4.7): captura del elemento con y sin foco y comparación de píxeles; si no cambia nada, indicio. Método y margen: una captura recortada (elemento + 16 px), tolerancia de 24 por canal y umbral de `max(8 píxeles, 0,4 % del área)`, con una segunda captura para medir el ruido. Se clasifica en *invisible* (sin cambio), *débil* (cambió el estilo pero apenas se ve) e *inconcluso* (ruido, tamaño, animaciones). Solo se hacen capturas de los pasos con indicios. Margen de error: puede fallar con indicadores sutiles (cambios de color mínimos) y con animaciones.
   - **Foco fuera de la pantalla:** el elemento con foco está entero fuera de la ventana (un panel oculto que sigue en el orden de tabulación). No se prueba si se ve el indicador, porque no hay nada que ver; es un indicio aparte.
   - **Foco tapado** (2.4.11): el elemento con foco queda tapado por contenido fijo o pegajoso (`fixed`/`sticky`) en todos sus puntos visibles. Un elemento sin tamaño no se evalúa.
   - **Cambio de contexto** (3.2.1): la URL cambia o se abre una ventana al recibir el foco.
3. **Enlace para saltar al contenido** (2.4.1): el primer Tab llega a un enlace interno con texto de salto, el destino existe y es visible, y Intro más Tab acaba en el destino o después.
4. **Zoom al 200 % y espaciado de texto** (1.4.4 y 1.4.12): en la página de inicio y el camino crítico, a escritorio (1366×768), se abre la página normal, a 683 px de ancho (lo que da un zoom del 200 %) y con el espaciado de texto del criterio 1.4.12 (interlineado 1,5, letras 0,12 em, palabras 0,16 em, párrafos 2 em). Solo cuenta lo nuevo respecto a la página normal: texto cortado por su caja (overflow oculto) y texto que se solapa con otro. Guarda una captura con los elementos marcados.
5. **Coherencia entre páginas** (3.2.3, 3.2.4, 3.2.6 y 2.4.5): con lo que cada página muestra de su menú, sus enlaces de cabecera y pie y su ayuda, compara el orden del menú, los nombres que recibe cada destino y el sitio de la ayuda (contacto, chat, preguntas frecuentes), y cuenta en cuántas páginas hay buscador y enlace al mapa del sitio. Necesita al menos dos páginas.
6. **Listas por página** (se guardan en `review-lists.json`): imágenes con alt y miniatura (falta, nombre de archivo, genérico, largo, repetido); enlaces con texto y destino (genéricos como "leer más", "aquí", "click"; mismo texto con destinos distintos; sin texto); esquema de encabezados (saltos de nivel, vacíos, páginas sin `h1`).

**Capturas:** se guardan en la carpeta `screenshots/` (y las miniaturas en `images/`) junto al informe, con tamaño razonable y un límite de 60 capturas; lo que no cabe se cuenta y se avisa.

**`--depth quick|full`** (por defecto `full`): `quick` solo ofrece las comprobaciones esenciales (teclado, enlace de salto, zoom y reflujo, textos alternativos, enlaces, encabezados y formularios), recorre con Tab y analiza el reflujo solo en la página de inicio y el camino crítico (máximo 100 pulsaciones) y lo indica claramente en la salida.

**Recuento del recorrido:** el informe dice cuántos elementos recorrió el foco de los que podían recibirlo (`reached` y `totalFocusables`); la diferencia son elementos ocultos, sin tamaño o que Tab no alcanza.

**Para la v0.2:** contraste de bordes, iconos y foco; simular colores forzados y reducir movimiento con capturas comparadas; listas de contenido con marcas de sospecha (imágenes, enlaces, encabezados); vista previa de lo que leería un lector de pantalla; un recorrido corto con Tab a 320 px centrado en el menú (si se llega a él, si se abre con Intro, si el foco entra), porque al 400 % de zoom en escritorio la web pasa a su versión móvil y las personas que usan teclado se encuentran con el menú hamburguesa; (el modo de contraste forzado y el movimiento reducido ya se citan arriba).

### 8.4 Cómo se arma la lista

- **Diez sesiones de trabajo:** teclado, zoom y reflujo, color y contraste, coherencia, pantalla y movimiento, contenido, formularios y procesos, lector de pantalla, móvil real y puntero, y "comprueba si existe". Cada comprobación pertenece a una (`SESSIONS` y `sessionOf` en `src/manual/checks.js`; las de componentes y las que axe no pudo decidir van a la sesión que les toca) y la lista sale ordenada por sesiones. Cada sesión lista sus páginas una sola vez (la unión de las de sus comprobaciones) y dice qué hace falta para hacerla. Todo criterio sigue teniendo al menos una comprobación.
- **Comprueba si existe:** comprobaciones rápidas, para lo que no se puede detectar con fiabilidad (atajos de una tecla, subtítulos en directo, activación por movimiento, y tiempo límite y proceso de pago cuando no hay señal).
- **Resultados `incomplete` de axe:** cada regla en la que axe no pudo decidir se convierte en una comprobación manual con un título claro (por ejemplo, "Contraste que no se ha podido medir (texto sobre imagen o degradado)") y los elementos concretos que hay que revisar (hasta cinco ejemplos, con su selector y su HTML).
- **Páginas:** las comprobaciones de teclado se hacen en la página de inicio, en las del camino crítico y en una página por cada tipo de plantilla. Las de lector de pantalla y móvil, en el camino crítico (o en la página de inicio si no hay). Las de un componente, en las páginas donde se detectó.
- **Datos:** `findings.json` guarda `components` (por página), `cookieBanner` (resumen) y `manual` (lista, páginas y motivo de cada una).

---

## 9. Peso de página

(La v0.1 lo mide con los eventos de red de Chromium: peso transferido por petición, sin contar la caché. Las recomendaciones salen de umbrales fijos en `src/scan/weight.js`: imágenes JPEG, PNG o GIF de más de 100 KB; imágenes con más de 1,5 veces los píxeles con que se muestran (tamaño mostrado × factor de píxeles de ese viewport) y más de 50 KB, y solo si lo están en todos los viewports donde se muestran; scripts de un mismo tercero de más de 200 KB en una página.)

Se registra por página y viewport:
- Peso total transferido.
- Desglose por tipo: imágenes, scripts, fuentes, CSS, otros.
- Número de peticiones.
- Dominios de terceros y su peso.
- Las cinco peticiones más pesadas.

El informe lo presenta como información y con recomendaciones concretas (imágenes sin formato moderno, imágenes más grandes de lo que se muestran, scripts de terceros pesados). No se calculan emisiones de CO2 en la v0.1. No se da ninguna nota ni ninguna cifra de "ahorro" estimado.

---

## 10. Informe

### 10.1 Estructura de `report.html`

1. **Resumen:** web analizada, fecha, muestra de páginas y por qué entró cada una, viewports, aviso visible sobre los límites del análisis automático.
2. **Por dónde empezar:** los cinco hallazgos prioritarios.
3. **Hallazgos:** agrupados por nivel de impacto. Cada hallazgo incluye:
   - Título en lenguaje claro.
   - Criterio WCAG y nivel.
   - A quién afecta (teclado, lector de pantalla, baja visión, daltonismo, discapacidad cognitiva, móvil).
   - Impacto, esfuerzo y alcance.
   - En cuántas páginas aparece y cuántas veces.
   - Cómo se arregla, con un ejemplo de código cuando aplique.
   - Ejemplos de elementos afectados (máximo cinco, desplegables), con selector y fragmento de HTML.
4. **Más allá de WCAG:** recomendaciones del apartado 7.8, si las hay.
5. **Comprobaciones manuales:** lista con casillas, generada según el apartado 8.
6. **Matriz de cobertura:** los 55 criterios con su veredicto (apartado 10.4).
7. **Lo que no se ha auditado:** contenido de terceros, documentos enlazados y estado de la declaración de accesibilidad (apartado 7.10).
8. **Peso de página.**
9. **Metodología:** herramientas y versiones, cómo se eligió la muestra (incluido si se respetó `robots.txt`), entorno de pruebas manuales (navegadores, lectores de pantalla y dispositivos usados), qué no cubre el análisis.

### 10.2 Requisitos del propio informe

- Un único archivo HTML autocontenido (CSS en línea, sin dependencias externas), para que se pueda enviar por correo o subir a cualquier sitio.
- WCAG 2.2 AA: encabezados correctos, landmarks, enlaces internos a cada sección, detalles desplegables con `<details>`, contraste suficiente, imprimible.
- Las casillas de comprobación manual pueden guardar su estado en el navegador, envuelto en try/catch.
- Debe pasar su propia auditoría sin errores.
- **Capturas:** van incrustadas en base64 mientras sumen unos 5 MB o menos, para que el informe siga siendo un único archivo. Si pasan de ese tamaño, el HTML usa rutas relativas a `screenshots/` e `images/` y el terminal avisa de que hay que conservar esas carpetas junto al informe.
- **Cabecera:** logotipo de la herramienta («LESS HUMAN / MORE HUMAN» en dos líneas, Inter ExtraBold trazada, `src/report/logo.js`) pequeño arriba a la izquierda (SVG con `currentColor`, en negativo sobre la cabecera); la autoría de Gorgona Studio queda en el pie. Jerarquía: h1 (web) > h2 (secciones) > h3 (grupos, por ejemplo «Bloqueantes · 4 hallazgos») > h4 (hallazgo o comprobación) > h5 (subapartados). Las cajas llevan `border-radius: 4px` (token `--radio-caja`). Los textos largos destacan con negrita las partes clave (marcador `**` en los archivos de idioma).
- **Comprobaciones:** la sección abre explicando en qué consiste y que la herramienta no sustituye el criterio de una persona consultora de accesibilidad. Las pruebas de las comprobaciones asistidas van dentro de cada comprobación (con sus capturas), y al principio hay un filtro «Ver solo las que tienen indicios» que oculta también el bloque plegado de las que no tienen indicios.
- **Bloques plegados por defecto:** criterios «No aplica (pendiente)», comprobaciones asistidas «Sin indicios, confirma tú», ejemplos de elementos a partir del primero, detalle del peso por página y metodología.
- **Hallazgos por gravedad:** la sección muestra un selector de pestañas (Bloqueantes, Graves, Moderados, Menores, con su recuento) y un solo grupo cada vez; se navega con ratón o con las flechas, Inicio y Fin. Un enlace a un hallazgo abre antes su pestaña. Sin JavaScript y al imprimir salen todos los grupos.
- **Propuestas y decisiones:** cada comprobación sale con una propuesta de la herramienta: «No cumple» (encontró indicios), «Sin indicios» (no encontró; no prueba que cumpla) o «Necesita tu revisión», con su prueba y una frase que dice qué encontró y en qué elemento. Dos botones: «Confirmar» (acepta la propuesta; no existe para «Necesita tu revisión») y «Cambiar» (No cumple, Cumple, No aplica o Pendiente). La herramienta nunca propone «Cumple»: solo lo pone la persona al confirmar o cambiar. Las decisiones se guardan en el navegador y se exportan e importan con los veredictos.
- **Modo revisión:** un diálogo que muestra una comprobación cada vez, con la prueba a la izquierda y la decisión a la derecha, barra de progreso que sigue la posición y atajos de teclado (1 No cumple, 2 Cumple, 3 No aplica, 4 Pendiente: deciden y pasan a la siguiente; C confirmar; V elegir con las flechas y Intro para pasar a la siguiente; S o J siguiente, K anterior, Esc salir). Todo el proceso se puede hacer solo con teclado: Tab recorre las opciones de decisión (cada una es una parada) e Intro decide la enfocada y pasa a la siguiente. Mientras el diálogo está abierto, el foco no sale de él (Tab del último control vuelve al primero, y Mayús+Tab al revés) y Esc lo cierra. Es un `dialog` nativo accesible con teclado y lector de pantalla.
- **De las decisiones a la matriz:** un criterio pasa a «No cumple» en cuanto una de sus comprobaciones se decide como «No cumple»; pasa a «Cumple» (o «No aplica» si todas lo son) solo cuando todas las que lo cubren están decididas y ninguna falla. Un criterio con fallos de axe o con hallazgos relacionados nunca baja de nivel por una decisión. Un veredicto elegido a mano en la matriz manda sobre el automático. Cada comprobación enlaza con sus criterios en la matriz y muestra el veredicto que tienen en ese momento (o cuántas comprobaciones faltan por decidir); un interruptor, activado por defecto, permite no pasar las decisiones a la matriz.
- **Criterio revisado:** un tick verde junto al criterio indica que ya está revisado. La nota es opcional: con ratón sale al elegir un veredicto; con teclado, al llegar al campo de notas después del veredicto (o al escribir una nota).
- **Matriz:** además de exportar los veredictos a JSON se pueden importar (para no perder el trabajo al cambiar de navegador o repetir el análisis). Los recuentos son cajas independientes y el aviso «Auditoría incompleta» desaparece cuando no queda ningún criterio pendiente.
- **Más allá de WCAG:** incluye los overlays y barras de accesibilidad detectados (apartado 7.8) y el resumen del banner de cookies.
- Pie de página en todos los informes: "Generated with Less Human, More Human, an open-source tool by Gala Hidalgo, Gorgona Studio", con enlace al repositorio. También en la versión impresa.
- Metadatos del HTML: `<meta name="generator" content="Less Human, More Human (Gorgona Studio)">`.

### 10.5 Resumen para cliente (`summary.html`)

Documento corto, en lenguaje claro, con más aire y sin tablas densas, para quien contrata la auditoría. La cabecera usa la identidad de Less Human, More Human; el pie mantiene la autoría. Cada resumen es un archivo HTML autocontenido que pasa su propia auditoría (WCAG 2.2 AA) y se imprime en A4.
- **Preliminar:** se escribe en cada ejecución junto a `report.html`. Insignia «Resumen preliminar» y la nota «Resumen generado automáticamente: todavía no lo ha revisado ninguna persona.» Los criterios pendientes se llaman «por revisar manualmente» y se aclara que no son fallos. Muestra la fecha del análisis, no el auditor.
- **Definitivo:** se descarga desde el botón «Exportar resumen para cliente» de la matriz del informe técnico, con los veredictos de la persona (el HTML lleva el resumen como plantilla y el navegador rellena los recuentos). Insignia «Resumen revisado», fecha del análisis, fecha de exportación y, solo si se pasó `--auditor`, «Auditoría firmada por». Está en el idioma del informe técnico (`--lang`).
- Contenido: qué se ha analizado, estado general (abre con una frase directa: problemas confirmados, indicios por confirmar y revisión manual pendiente; después los recuadros por veredicto), por dónde empezar (las tres primeras mejoras que tienen explicación propia, quién las hace y esfuerzo; nunca una regla sin explicación ni con el título técnico de axe), lo que no se ha revisado, otras observaciones (por ejemplo, una barra de accesibilidad), siguientes pasos pensados para el cliente y límites. En el resumen, «No aplica (pendiente)» se suma a «Por revisar»; en el revisado, un «No aplica» que la persona no ha tocado ni confirmado también cuenta como por revisar. El preliminar dice que la revisión manual está pendiente y la hará quien firma la auditoría. Nunca dice que la web cumpla ni muestra una nota.

### 10.3 `report.json`

Los mismos datos que el HTML, sin formato, para reutilizarlos en otras herramientas: muestra, hallazgos, comprobaciones manuales y asistidas, matriz de cobertura, contenido de terceros, documentos, declaración de accesibilidad y peso de página. `findings.json` se escribe con el mismo contenido mientras no exista el HTML.

### 10.4 Matriz de cobertura y veredictos

Es lo que convierte el resultado del análisis en una auditoría completa. Cada uno de los 55 criterios tiene un veredicto:

| Veredicto | Cuándo |
|---|---|
| **No cumple** | Hay al menos un fallo confirmado (automático o manual) |
| **Cumple** | La auditora lo ha verificado y no hay fallos |
| **No aplica** | No existe el contenido al que se refiere (por ejemplo, no hay vídeo) |
| **Posible fallo** | Una regla de axe relacionada con el criterio ha fallado, pero el fallo no está confirmado para este criterio; la auditora debe revisarlo |
| **Pendiente** | Requiere revisión humana y todavía no se ha hecho |

Cómo se rellena:
1. La herramienta precompleta lo que puede: "No cumple" si axe-core encontró fallos, "No aplica (pendiente de confirmar)" si no detectó el componente, y "Pendiente" en el resto. Nunca marca "Cumple" por su cuenta, porque que axe no encuentre fallos no significa que no los haya.
   - **Indicios asistidos:** si una comprobación asistida (apartado 8.3) da "Indicios de fallo", los criterios que cubre pasan a "Posible fallo" con esa comprobación como origen; "Sin indicios" no cambia nada. El recorrido con Tab, que solo resume las demás, no cuenta por sí solo.
   - **"No aplica (pendiente de confirmar)":** solo cuando todas las comprobaciones que cubren el criterio dependen de un componente que no se ha detectado. Las comprobaciones "Comprueba si existe" no dan "No aplica": dan "Pendiente".
   - **Criterios relacionados:** algunas reglas de axe llevan, además de los criterios que axe les asigna, otros relacionados (por ejemplo, un campo sin etiqueta afecta a 4.1.2 y también a 1.3.1 y 3.3.2). En la matriz, los criterios relacionados se marcan como "Posible fallo" (en inglés, "Possible failure"), nunca como "No cumple": solo la auditora puede confirmar el fallo. La lista de criterios relacionados por regla vive en el código (`RELATED_WCAG`).
2. La auditora abre el informe, hace las comprobaciones manuales y cambia el veredicto de cada criterio, con una nota opcional.
3. El estado se guarda en el navegador (try/catch) y se puede exportar a JSON.
4. Un modo "versión final" oculta los controles de edición y deja el informe listo para entregar o imprimir.

El resumen muestra cuántos criterios hay en cada estado. Mientras quede alguno "Pendiente", el informe lo indica como auditoría incompleta.

---

## 11. Pruebas

- **Web con errores conocidos:** la demo Before and After de W3C WAI (versión "inaccesible"). La herramienta tiene que encontrar los errores automatizables documentados.
- **Web bien hecha:** la versión accesible de la misma demo. No debe haber falsos positivos graves.
- **El propio informe:** se audita con la herramienta.
- **Casos límite:** web sin sitemap, sitemap con más páginas que `--max-pages`, página que da error 404 o tarda demasiado (se registra y se continúa), página con banner de cookies que tapa todo.
- Pruebas unitarias para la agrupación, la detección de plantilla y la priorización, con resultados de axe guardados como datos de prueba.
- **Prueba de cobertura:** cada uno de los 55 criterios A y AA de WCAG 2.2 lo cubre una regla de axe o al menos una comprobación manual. Si alguno queda sin cubrir, la prueba falla.

---

## 12. Definición de terminado (v0.1)

- [x] `npx less-human-more-human <url>` funciona en una máquina limpia (comprobado con la 0.1.0 publicada; la primera vez hay que descargar Chromium y la herramienta imprime el comando exacto).
- [x] Selecciona una muestra representativa a partir del sitemap (apartado 5.1).
- [x] La matriz de cobertura incluye los 55 criterios y permite completar y exportar los veredictos (apartado 10.4).
- [x] Lista el contenido de terceros, los documentos enlazados y el estado de la declaración de accesibilidad.
- [x] Agrupa, detecta plantilla y prioriza según el apartado 6.
- [x] Genera las comprobaciones manuales según el apartado 8.
- [x] Registra el peso de página.
- [x] El informe HTML cumple el apartado 10 y pasa su propia auditoría.
- [x] Pasa las pruebas del apartado 11.
- [x] README completo, licencia MIT y `.gitignore`.
- [x] Informe de ejemplo publicado en GitHub Pages (`docs/example/`, sobre cinco páginas de la versión «antes» de la demo Before and After del W3C WAI, 13 de diciembre de 2026).
- [x] Release en GitHub y paquete publicado en npm (0.1.0 y 0.1.1 el 13 de diciembre de 2026; la release de GitHub es la v0.1.1, la primera versión completa).

---

## 13. Forma de trabajar en este repo

- Avanzar por partes y no pasar a la siguiente hasta que la anterior funcione y tenga pruebas.
- Un commit por cada cambio que funcione, con un mensaje claro en inglés y en imperativo ("Add template detection").
- Después de cada commit, push.
- No añadir dependencias sin explicar por qué.
- No subir nunca archivos `.env`, claves ni informes de webs de clientes.
- Si una decisión no está en este documento, preguntar antes de inventarla.

---

## 14. Decisiones tomadas

- **Nombre del paquete en npm:** `less-human-more-human` (nombre reservado el 17 de noviembre de 2026; primera versión funcional, la 0.1.0, publicada el 13 de diciembre de 2026).
- **Correo de contacto:** `hello@gorgona.studio` (Gorgona Studio). Es el que se muestra en el README, en `package.json` y en las guías. Los commits siguen con el correo vinculado a la cuenta de GitHub.
- **Licencia:** MIT. Copyright de Gala Hidalgo (Gorgona Studio).
- **Idioma:** inglés y español desde la v0.1, a elegir con `--lang`. Por defecto, el idioma del sistema si es español; si no, inglés.
- **Umbral de plantilla:** 80% de las páginas, global o por tipo de página, con un mínimo de 3 páginas (apartado 6.3).
- **`robots.txt`:** se ignoran los `Disallow` por defecto y se respetan con `--respect-robots`. El README advierte: usar solo en webs sobre las que se tiene permiso para auditar.
- **Tipo de plantilla en la v0.1:** solo por patrón de URL; la huella de la estructura HTML queda para la v0.2.

### Decisiones para el caso de estudio

Estas decisiones son parte de la memoria del proyecto: se redactan aquí con su motivo para poder contarlas después en el caso de estudio.

**Los veredictos: el trabajo de la auditora, no un entregable.**
- *Qué son.* Un veredicto por cada uno de los 55 criterios (No cumple, Cumple, No aplica, Posible fallo, Pendiente) con una nota opcional, más las decisiones de cada comprobación manual. La herramienta precompleta lo que puede y nunca pone «Cumple» por su cuenta: eso solo lo decide una persona. Los veredictos son lo que convierte un escaneo en una auditoría.
- *Dónde viven.* En el navegador de quien audita (try/catch, sin servidor), porque el principio es que ningún dato sale de la máquina.
- *Por qué se exportan e importan.* El navegador guarda el trabajo solo en ese navegador y en ese archivo. Un JSON de veredictos sirve como copia de seguridad, para seguir en otro navegador u ordenador, para pasar el trabajo a otra persona y para no perderlo al repetir el análisis. Es un archivo de trabajo para el equipo, con todo el detalle (veredictos, notas, decisiones).
- *Diferencia con el resumen para el cliente.* El JSON es para volver a cargar el trabajo; el resumen es un documento que se lee y se imprime, con recuentos, por dónde empezar, lo que falta por revisar y los límites, sin notas ni tablas. Se genera a partir de los veredictos, de modo que el resumen revisado refleja lo que la auditora haya rellenado. Dos archivos distintos para dos lectores distintos: quien audita y quien contrata.

**El modo revisión: acelerar la revisión manual y hacerla fácil de documentar.**
- *El problema.* La parte manual de una auditoría de accesibilidad es larga y repetitiva: decenas de comprobaciones, cada una con sus pruebas, y después hay que reflejar cada resultado en la matriz de criterios. Lo habitual es hacerlo a mano, con hojas de cálculo y notas sueltas, lo que cuesta tiempo y deja poco rastro de qué se decidió y por qué.
- *La decisión.* Una vista dentro del propio informe (un diálogo nativo accesible) que enseña una comprobación cada vez, con la prueba a la izquierda y la decisión a la derecha, y barra de progreso que sigue la posición. La herramienta propone («No cumple», «Sin indicios» o «Necesita tu revisión») y la persona decide con «Confirmar» o «Cambiar». Nunca propone «Cumple».
- *Cómo reduce el trabajo.* Las decisiones pasan solas a la matriz de cobertura (con un interruptor para desactivarlo) y cada comprobación enlaza con sus criterios, mostrando su veredicto en vivo. No hay que hacer lo mismo dos veces. Las sesiones agrupan las comprobaciones por herramienta y páginas, para trabajar de seguido sin cambiar de contexto.
- *Cómo deja rastro.* Cada decisión se guarda con su fecha y se exporta con los veredictos, de forma que la revisión queda documentada sin escribir nada aparte. La nota por criterio es opcional: el tick de «criterio revisado» sale al elegir un veredicto con ratón o al pasar por el campo de notas con teclado.
- *Pensado para teclado desde el principio.* Es una herramienta de accesibilidad y su propio flujo tiene que serlo: todo el proceso se puede completar sin ratón (números 1 a 4 para decidir, Tab y Intro para recorrer y decidir, C para confirmar, S y K para moverse, Esc para salir), con el foco atrapado en el diálogo mientras está abierto, y pasa su propia auditoría con el diálogo abierto.
- *Por qué dentro del informe.* Un solo archivo autocontenido, sin instalar nada ni enviar datos: se puede enviar por correo y la persona sigue trabajando donde lo dejó.

### Pendiente de probar

- Una web multilingüe real. Las pruebas de la fase 3 usan webs locales con y sin `hreflang`; falta comprobar el emparejamiento de idiomas, las homes por idioma y el aviso de `hreflang` ausente en una web real.
