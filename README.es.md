<div align="center">

<img src="docs/img/logo.png" alt="Moodle Student Bridge" width="320">

# 🎓 Moodle Student Bridge

**Conecta a Claude (o cualquier cliente MCP) con tu Moodle como estudiante.**<br>
Entregas, enunciados, rúbricas, archivos del curso, notas, asistencia y mensajes, dentro del chat,<br>
con widgets interactivos con aspecto de Moodle. Sin pedirle un token de API a la universidad.

[![npm version](https://img.shields.io/npm/v/moodle-student-bridge?color=cb3837&logo=npm)](https://www.npmjs.com/package/moodle-student-bridge)
[![npm downloads](https://img.shields.io/npm/dt/moodle-student-bridge?color=cb3837&label=descargas)](https://www.npmjs.com/package/moodle-student-bridge)
[![npm provenance](https://img.shields.io/badge/npm-provenance-2ea44f?logo=npm)](https://www.npmjs.com/package/moodle-student-bridge#provenance)
[![CI](https://github.com/MattSeb15/moodle-student-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/MattSeb15/moodle-student-bridge/actions/workflows/ci.yml)<br>
[![MCP Apps](https://img.shields.io/badge/MCP_Apps-20_widgets-6f42c1)](docs/WIDGETS.md)
[![Claude Desktop](https://img.shields.io/badge/Claude_Desktop-.mcpb-d97757)](https://github.com/MattSeb15/moodle-student-bridge/releases/latest)
[![Node](https://img.shields.io/node/v/moodle-student-bridge?color=339933&logo=node.js&logoColor=white)](package.json)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)

🇬🇧 [Read in English](README.md) · [Instalar](#instalar) · [Widgets](#widgets) · [Herramientas](#herramientas-mcp) · [Modo remoto](#usarlo-desde-claudeai-y-el-celular-modo-remoto) · [Cambios](CHANGELOG.md)

<img src="docs/img/inicio.png" alt="Widget del resumen semanal: contadores, vencidas, por entregar con botón Entregar, anuncios y notificaciones sin leer" width="760">

</div>

Está pensado para estudiantes cuya universidad **no les da un token de API**: usa el mismo token que
la **app móvil oficial de Moodle** (servicio `moodle_mobile_app`), que cualquier alumno puede obtener
con su propia cuenta. Funciona con cualquier Moodle que tenga la app móvil habilitada.

> Proyecto independiente; no está afiliado a Moodle Pty Ltd. **Por defecto solo lee.** El
> [modo escritura](#modo-escritura-opcional) (entregar, editar y borrar entregas, mensajes, foros)
> hay que activarlo a propósito y siempre pide confirmación.

## ✨ Lo más destacado

- 🧩 **20 widgets interactivos** ([MCP Apps](https://github.com/modelcontextprotocol/ext-apps)): línea de tiempo, calendario del mes, página del curso, calificaciones, asistencia, mensajes, foros y más, con aspecto de Moodle pero más fáciles de leer. *(1.11)*
- 📤 Botón **Entregar en Moodle** en cada tarea pendiente: abre la tarea lista para subir el archivo (`action=editsubmission`) y Moodle aplica sus propias reglas. *(1.10.1)*
- 📄 **Lee los archivos del curso**: PDF por páginas, **PDF escaneados como imágenes** que la IA puede leer, Word y Excel en Markdown con tablas de verdad, PowerPoint y HTML. *(1.10.1)*
- 🏫 **Funciona en distintas universidades**: revisa qué funciones admite tu Moodle y oculta las herramientas que no funcionarían. *(1.10.1)*
- 📱 **Úsalo donde quieras**: Claude Desktop (`.mcpb` con doble clic), Claude Code, claude.ai y la app de Claude del celular (modo remoto, despliegue en Render con un clic), además de Gemini CLI, ChatGPT, VS Code, Cursor y otros clientes MCP.
- 🔒 **Seguro por diseño**: solo lectura por defecto, confirmación en dos pasos para cada cambio, el token se borra de todas las respuestas, modo anónimo para compañeros y versiones de npm publicadas con **provenance** desde GitHub Actions.

## Qué puedes pedirle

- *"¿Qué tengo pendiente esta semana?"*
- *"Revisa la tarea del proyecto de Física y hazme un plan según la rúbrica."*
- *"Lee el PDF de Leyes de Kepler y resúmelo."*
- *"Revisa mi informe contra la rúbrica antes de entregarlo."*
- *"¿Cómo voy en Cálculo? ¿Cuánto necesito en el final?"*
- *"¿Cuántas faltas más puedo tener en Física?"*
- *"¿Con quién me tocó el grupo de Cálculo?"*
- *"Entrega `guia6.zip` en la Guía 6."* (modo escritura: primero la vista previa, luego confirmas)

📖 **[Casos de uso con ejemplos](docs/CASOS_DE_USO.md)**: organizar la semana, entender rúbricas, estudiar con los PDFs del curso, revisar tu trabajo antes de entregar, grupos y más.

## Instalar

Primero necesitas tu token de Moodle ([paso 1](#1-obtener-tu-token), un comando). Luego elige dónde usarlo:

| Dónde | Cómo | Guía |
|---|---|---|
| **Claude Desktop** | Descarga `moodle-student-bridge.mcpb` de la [última versión](https://github.com/MattSeb15/moodle-student-bridge/releases/latest), ábrelo con doble clic y pega tu URL y tu token | [abajo](#2-conectarlo-a-claude-u-otro-cliente-mcp) |
| **Claude Code (plugin)** | `/plugin install moodle-student-bridge --marketplace MattSeb15/moodle-student-bridge`; pide tu URL y tu token | [plugin/README.md](plugin/README.md) |
| **Claude Code (plugin, tu servidor remoto)** | `/plugin install moodle-student-bridge-remote --marketplace MattSeb15/moodle-student-bridge`; pide la URL de tu servidor | [plugin-remoto/README.md](plugin-remoto/README.md) |
| **Claude Code** | `claude mcp add moodle-student -e MOODLE_URL=… -e MOODLE_TOKEN=… -- npx -y moodle-student-bridge` | [abajo](#2-conectarlo-a-claude-u-otro-cliente-mcp) |
| **claude.ai y la app de Claude del celular** | Despliega tu propio servidor (un clic en Render) y agrégalo como conector personalizado | [docs/REMOTO.md](docs/REMOTO.md) |
| **Gemini CLI, ChatGPT, VS Code, Cursor, LM Studio, Ollama…** | Servidor MCP estándar por stdio o HTTP | [docs/CLIENTES.md](docs/CLIENTES.md) |

## Widgets

En los clientes que soportan [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) (Claude, ChatGPT, VS Code…),
20 herramientas abren una **vista interactiva dentro del chat** con aspecto de Moodle pero más fácil de leer:
compacta, con secciones plegables, "Ver más" en los textos largos, las tablas de los profesores dibujadas como
tablas, tema claro y oscuro, y el botón **📤 Entregar en Moodle** donde corresponde. Los demás clientes reciben
el mismo texto de siempre.

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/img/vencimientos.png" alt="Widget de línea de tiempo"><br><sub><b>Línea de tiempo</b> · <code>proximos_vencimientos</code>: urgencia en color y 📤 Entregar en Moodle</sub></td>
    <td width="50%" valign="top"><img src="docs/img/calendario.png" alt="Widget de calendario"><br><sub><b>Calendario</b> · <code>calendario</code>: vista del mes con filtros por tipo</sub></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/tarea.png" alt="Widget de tarea"><br><sub><b>Tarea</b> · <code>ver_tarea</code>: fechas, enunciado, estado de la entrega y comentario</sub></td>
    <td valign="top"><img src="docs/img/curso.png" alt="Widget de página del curso"><br><sub><b>Página del curso</b> · <code>ver_curso</code>: secciones plegables, ✓ de completado, rúbricas en tabla</sub></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/calificaciones.png" alt="Widget de calificaciones"><br><sub><b>Calificaciones</b> · <code>calificaciones</code>: categorías, ponderaciones y porcentajes en color</sub></td>
    <td valign="top"><img src="docs/img/asistencia.png" alt="Widget de asistencia"><br><sub><b>Asistencia</b> · <code>asistencia</code>: por parcial, total como promedio y faltas que quedan</sub></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/participantes.png" alt="Widget de participantes"><br><sub><b>Participantes</b> · <code>participantes</code>: roles, grupos, último acceso y búsqueda</sub></td>
    <td valign="top"><img src="docs/img/conversacion.png" alt="Widget de conversación"><br><sub><b>Mensajes</b> · <code>ver_conversacion</code>: la conversación en burbujas</sub></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/vista-previa.png" alt="Widget de vista previa de una acción"><br><sub><b>Vista previa</b> · <code>preparar_*</code>: qué pasará, avisos y bloqueos (se confirma en el chat)</sub></td>
    <td valign="top"><img src="docs/img/resultado.png" alt="Widget de resultado de confirmar"><br><sub><b>Resultado</b> · <code>confirmar</code>: qué se hizo y el enlace para comprobarlo en Moodle</sub><br><br><img src="docs/img/inicio-movil.png" alt="Resumen semanal en tema oscuro en una pantalla angosta" width="200"><br><sub>Tema oscuro en pantalla de celular</sub></td>
  </tr>
</table>

Además: resumen semanal, cursos, resumen de notas, trabajos atrasados, lista de mensajes, anuncios, discusiones
del foro, notificaciones, grupos y archivos privados. Los widgets no hacen peticiones de red (CSP vacía), nunca
escriben en Moodle y nunca muestran preguntas de cuestionarios. Lista completa: [docs/WIDGETS.md](docs/WIDGETS.md).

<sub>Las capturas usan datos de ejemplo.</sub>

## Herramientas MCP

| Herramienta | Qué hace |
|---|---|
| `resumen_semanal` | Todo lo pendiente y lo nuevo en una sola llamada |
| `proximos_vencimientos` | Línea de tiempo: lo que vence en los próximos N días (y lo vencido) |
| `calendario` | Calendario completo día por día: entregas, apertura/cierre de cuestionarios, clases (asistencia) y eventos; exporta .ics o da el enlace de suscripción oficial |
| `trabajos_atrasados` | Lo vencido: lo que aún puedes entregar tarde, borradores sin enviar y lo que ya se perdió |
| `listar_cursos` | Cursos en los que estás matriculado |
| `listar_tareas` | Tareas por curso con fechas |
| `ver_tarea` | Enunciado, rúbricas, adjuntos, estado de tu entrega y retroalimentación |
| `cuestionarios` | Cuándo abren/cierran, tiempo límite, intentos usados y mejor nota |
| `ver_curso` | Secciones, recursos, archivos y enlaces de un curso |
| `leer_archivo` | Lee PDF por páginas (las **escaneadas** van como imágenes para que la IA las lea), Word en Markdown con tablas, PowerPoint, Excel como tablas, HTML e imágenes |
| `anuncios` / `ver_discusion` | Avisos de profesores y foros |
| `notificaciones` | La campana: notas publicadas, retroalimentación, cambios (no las marca como leídas) |
| `mensajes` | Conversaciones de mensajería |
| `ver_conversacion` | Lee una conversación completa (nunca la marca como leída) |
| `calificaciones` | Tu libro de calificaciones por curso |
| `asistencia` | Tu asistencia por materia y parcial: porcentaje, sesiones registradas/totales, máximo alcanzable y cuántas faltas más puedes tener sin bajar del mínimo (70 % por defecto, configurable); avisa si hay una sesión abierta para marcar |
| `resumen_notas` | La nota total de todas tus materias en una llamada, de menor a mayor |
| `revisar_intento` | Revisa un intento **terminado** de un cuestionario: tus respuestas, puntaje y la retroalimentación que el profe permita |
| `ver_actividad` | Lee una actividad: páginas, libros (por capítulo), carpetas, enlaces, etiquetas y archivos |
| `novedades` | Qué cambió en las últimas N horas: materiales nuevos o actualizados, tareas, notas, foros |
| `descargar_materiales` | Descarga los archivos de un curso o sección a Descargas, sin repetir lo que ya tienes |
| `buscar` | Busca un tema en secciones, actividades, archivos y foros; opcionalmente dentro de los PDF y documentos |
| `participantes` | Profesores y compañeros del curso con rol y último acceso; filtra por tu grupo, nombre o rol |
| `mis_grupos` | Tus grupos en cada curso con sus integrantes (Moodle no muestra a estudiantes los integrantes de grupos ajenos) |
| `archivos_privados` | Tus archivos privados de Moodle (se puede entregar desde ahí) |
| `quien_soy` | Comprueba con qué cuenta estás conectado |
| `estado_conexion` | Diagnóstico: token, versión, modo y qué funciones admite tu Moodle |

Cursos y tareas se pueden indicar por id o por parte del nombre (`"fisica"`, `"segundo parcial"`).

## Comandos rápidos

Prompts que combinan varias herramientas. En Claude aparecen como atajos:

| Comando | Qué hace |
|---|---|
| `/semana` | Plan de la semana: entregas, cuestionarios, clases, alertas de asistencia y prioridades |
| `/como-voy` | Notas, asistencia y atrasados por materia, y qué atender primero |
| `/ponme-al-dia` | Qué cambió en las últimas N horas (por defecto 72) |
| `/preparar-examen` | Guía de estudio, tus puntos débiles según intentos anteriores y un simulacro |
| `/revisar-tarea` | Revisa tu trabajo contra el enunciado y la rúbrica antes de entregar (nunca entrega) |

## 1. Obtener tu token

```bash
npx moodle-student-bridge-token
```

El asistente te pregunta cómo inicias sesión:

- **Usuario y contraseña de Moodle** → obtiene el token directamente.
- **Microsoft / Google / SSO** → te da un enlace `launch.php`. Ábrelo con tu sesión iniciada y las
  DevTools abiertas (F12 → Network), copia la redirección `moodlemobile://token=...` y pégala.

Comprueba el token y lo guarda en `.env`:

```
MOODLE_URL=https://moodle.tu-universidad.edu
MOODLE_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
MOODLE_TZ=America/Guayaquil   # opcional
```

## 2. Conectarlo a Claude (u otro cliente MCP)

Es un servidor MCP estándar: también funciona con **Gemini CLI, ChatGPT, VS Code Copilot, Cursor,
LM Studio, Open WebUI / Ollama, Codex CLI** y otros. Configuración de cada uno:
[docs/CLIENTES.md](docs/CLIENTES.md). Claude sigue siendo el cliente principal y el más probado.

Cada universidad habilita funciones distintas: el Bridge oculta solo lo que tu aula no admite. Lista de
aulas probadas y cómo reportar la tuya: [docs/COMPATIBILIDAD.md](docs/COMPATIBILIDAD.md).


**Claude Desktop (lo más fácil):** descarga `moodle-student-bridge.mcpb` de la
[última versión](https://github.com/MattSeb15/moodle-student-bridge/releases/latest), ábrelo con
doble clic y pega tu URL y token en el formulario.

**Claude Code:**

```bash
claude mcp add moodle-student --scope user \
  -e MOODLE_URL=https://moodle.tu-universidad.edu -e MOODLE_TOKEN=tu_token \
  -- npx -y moodle-student-bridge
```

**Desde el código fuente:**

```bash
git clone https://github.com/MattSeb15/moodle-student-bridge.git
cd moodle-student-bridge && npm install
npm run token     # crea el .env
npm run probar    # prueba: tu usuario y lo que vence esta semana
claude mcp add moodle-student --scope user -- node /ruta/a/moodle-student-bridge/src/index.js
```

## Usarlo desde claude.ai y el celular (modo remoto)

Córrelo como servidor web y agrégalo a claude.ai como **conector personalizado**: funciona en el
navegador y en la app de Claude del celular.

```bash
npx moodle-student-bridge --http --nueva-clave   # genera MOODLE_REMOTO_CLAVE
npm run remoto                                   # + un túnel, o despliega el Dockerfile
```

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/MattSeb15/moodle-student-bridge)

Cuando el token caduque, dile a Claude *"conecta Moodle"* y renuévalo desde una página de tu servidor
(también con Microsoft o Google). URL del conector: `https://tu-dominio/mcp/<MOODLE_REMOTO_CLAVE>`. Tu token de Moodle se queda en tu
servidor. Las descargas funcionan con **enlaces temporales en el chat** (sueltas o en ZIP). Para
entregar, Claude te da el enlace 📤 de la tarea en Moodle, abierta lista para subir tu archivo. Por defecto solo lectura; en remoto la escritura
exige **dos** variables: `MOODLE_ESCRITURA=1` y `MOODLE_REMOTO_ESCRITURA=1`. Guía completa: [docs/REMOTO.md](docs/REMOTO.md).

## Modo escritura (opcional)

Con `MOODLE_ESCRITURA=1` (o la casilla *Enable write mode* en Claude Desktop) aparecen herramientas
para **modificar** tu Moodle:

| Herramienta | Qué prepara |
|---|---|
| `preparar_entrega` | Entregar o **editar** una tarea: archivos locales, archivos privados (`privados`) y/o texto en línea; modo `reemplazar` o `agregar`. En remoto, los archivos se suben en Moodle con el enlace 📤 de `ver_tarea` |
| `preparar_borrado_entrega` | **Eliminar** tu entrega |
| `preparar_mensaje` | Mensaje privado (`"yo"` = tus notas personales, un id de conversación o un nombre) |
| `preparar_publicacion_foro` | Responder en una discusión o abrir una nueva |
| `preparar_edicion_foro` / `preparar_borrado_foro` | Editar o borrar un mensaje tuyo |
| `preparar_asistencia` | Marcar tu asistencia en una sesión abierta **ahora** (Presente por defecto) |
| `confirmar` | Ejecuta lo preparado con su código |
| `historial_acciones` | Lo que se ejecutó desde tu equipo |

**Siempre en dos pasos:**

1. `preparar_*` **solo lee y comprueba**, sin cambiar nada. Devuelve un resumen de lo que va a pasar
   y un código de confirmación (6 caracteres, un solo uso, caduca en 10 min). Si algo lo impide, no
   hay código.
2. `confirmar` con ese código **vuelve a comprobar todo con datos frescos** y recién entonces ejecuta.
   Si la situación cambió (p. ej. la tarea cerró), cancela sin enviar nada.

**Qué comprueba antes de una entrega:**

- Si la tarea **admite entrega en línea** (algunas están "abiertas" pero se entregan en clase).
- Si **ya abrió**, si pasó la **fecha límite de corte**, si el profesor la **bloqueó**, o si Moodle ya
  **no permite editarla** (p. ej. enviada para calificar en tareas con borradores).
- **Estado actual** (sin entregar / borrador / enviada / reabierta) y si **ya fue calificada**.
- **Entrega tardía**: avisa si la fecha de entrega ya pasó.
- **Entrega grupal**: avisa que afecta a todo el grupo; bloquea si exige grupo y no tienes.
- **Borradores**: si al guardar queda enviada directamente o si después ya no podrás editar.
- **Intentos**: intento actual, máximo y cómo se reabre.
- **Tiempo límite**: avisa que se inicia el temporizador.
- **Declaración de entrega**: la muestra y exige aceptarla.
- **Archivos**: cantidad máxima, tamaño, tipos permitidos (incluye grupos como `archive` o
  `document`), archivos vacíos o con nombre repetido, y qué archivos actuales se **eliminarán**.

El historial se guarda en `~/.moodle-student-bridge/historial.jsonl` (configurable con
`MOODLE_HISTORIAL`) y nunca incluye el token.

## ⚠ Modo restringido: cuestionarios (desarrollo y demostración)

> **Aviso:** usar herramientas de IA en evaluaciones puede violar el reglamento de tu institución y tener
> consecuencias académicas graves. Este modo existe **solo para desarrollo, investigación y para demostrar**
> lo que el MCP es capaz de hacer, y está diseñado para que la IA **no** te ayude a responder. **Su uso es
> responsabilidad total y exclusiva del estudiante**; los autores no se hacen responsables. Lee los riesgos
> en [docs/MODO_RESTRINGIDO.md](docs/MODO_RESTRINGIDO.md) antes de activarlo.

Permite abrir un cuestionario, navegar el intento, **marcar la letra que tú digas** y enviarlo. Está
**desactivado por defecto** y tiene varias barreras:

- **Triple llave:** `MOODLE_MODO_RESTRINGIDO=1` + `MOODLE_ESCRITURA=1` + `MOODLE_ACEPTO_RESPONSABILIDAD=si`.
  No se puede activar desde el formulario de Claude Desktop.
- **En el servidor remoto** exige además `MOODLE_REMOTO_ESCRITURA=1` y `MOODLE_REMOTO_RESTRINGIDO=1`.
- **Modo ciego:** la IA **nunca recibe el enunciado ni el texto de las opciones**; solo ve números de pregunta,
  tipos y letras. Tú lees las preguntas en Moodle y le dices qué letra marcar. Además, tiene prohibido pedirte
  que se las copies o responderlas si las pegas.
- **Aceptas los riesgos en cada intento:** antes de iniciar, se muestran los riesgos (sanciones, rastro en
  Moodle, pérdida del intento, datos enviados a la IA) y debes aceptarlos expresamente.
- **No se esquiva nada:** si el cuestionario exige Safe Exam Browser o ventana segura, se bloquea; la
  contraseña solo puede ser la que dio el profesor; si Moodle impide el acceso, se respeta.
- **Iniciar** (consume un intento y arranca el reloj) y **enviar** (definitivo) piden código de confirmación.
- El aviso aparece al arrancar, en `estado_conexion` y en cada respuesta de estas herramientas. Todo queda
  en el historial.

Herramientas: `restringido_ver_cuestionario`, `restringido_preparar_intento`, `restringido_ver_preguntas`,
`restringido_marcar` y `restringido_preparar_envio` (+ `confirmar`). Tipos de pregunta: opción múltiple
(una o varias), verdadero/falso, respuesta corta o numérica, emparejamiento y ensayo. Estado: **beta**.

Para **estudiar** no hace falta este modo: `revisar_intento` revisa intentos ya terminados.

## 3. Recordatorios en el celular (opcional)

Usa [ntfy](https://ntfy.sh): gratis y sin cuenta.

1. Instala la app **ntfy** (Android/iOS) y suscríbete a un tema con un nombre **largo y difícil de
   adivinar** (ej. `moodle-ana-8f3k2q9z`). Cualquiera que conozca el nombre puede leer los avisos.
2. Elige dónde se ejecuta:
   - **En la nube con GitHub Actions** (funciona con la PC apagada): haz un fork de este repo y
     añade en *Settings → Secrets and variables → Actions* los secretos `MOODLE_URL`,
     `MOODLE_TOKEN` y `NTFY_TOPIC`. Luego activa los workflows en la pestaña *Actions* (en los
     forks vienen desactivados). `recordatorios.yml` corre cada hora y manda el resumen del día a
     las 07:00 (hora de Ecuador; cámbialo en el `cron`). Los secretos van cifrados y los
     registros solo muestran cuántos avisos se enviaron, nunca su contenido, así que el fork
     puede ser público.
   - **En tu PC**: programa `node src/recordar.js` cada hora y `node src/recordar.js --resumen` una
     vez al día (Programador de tareas de Windows o `cron`).
3. Prueba sin enviar nada: `npm run recordar -- --prueba`.

Qué recibes:

- ⏰ Un aviso **24 h** y otro **3 h** antes de cada entrega pendiente (`RECORDAR_HORAS=24,3`).
- 📝 Aviso cuando publican una **calificación o retroalimentación**.
- 📍 Aviso antes de que empiece una **clase con asistencia**, para no perder la ventana de marcado (`RECORDAR_ASISTENCIA=0` para desactivarlo).
- 📚 Un **resumen diario** con lo que vence en la semana.

Ya entregaste algo → deja de avisarte (Moodle ya no lo marca como pendiente).

Privacidad: los avisos (nombre de la tarea y curso) pasan por el servidor de ntfy. Si prefieres,
usa tu propio servidor con `NTFY_SERVER` y `NTFY_TOKEN`.

## Varios Moodle

Agrega más sitios al `.env` con un sufijo (o con `npm run token -- --perfil instituto`):

```
MOODLE_URL=https://moodle.universidad.edu
MOODLE_TOKEN=...
MOODLE_NOMBRE=universidad         # opcional (por defecto "principal")
MOODLE_URL_INST=https://moodle.instituto.edu
MOODLE_TOKEN_INST=...
MOODLE_NOMBRE_INST=instituto
```

Luego usa `sitios` y `cambiar_sitio`. Hay un sitio activo a la vez; al cambiar se descartan las acciones de escritura preparadas.

## Modo anónimo

Con `MOODLE_ANONIMO=1`, tus compañeros aparecen ante la IA como alias estables (`Estudiante-7KQ2`): sus
nombres (en varias formas) y correos se reemplazan en **toda** salida, incluidos foros y mensajes.
Los profesores y tú no cambian. Puedes escribirle a alguien por su alias. Si no se puede cargar la lista
de alias, las herramientas devuelven un error en vez de mostrar nombres. Es un esfuerzo razonable: un
nombre de pila suelto o un apodo dentro de un mensaje no se reemplaza.

## Variables de entorno

| Variable | Uso |
|---|---|
| `MOODLE_URL`, `MOODLE_TOKEN` | Obligatorias |
| `MOODLE_TZ` | Zona horaria para fechas (por defecto la del sistema) |
| `MOODLE_DESCARGAS` | Carpeta para archivos descargados (por defecto `~/Downloads/moodle-student-bridge`) |
| `MOODLE_PAGINAS_POR_LECTURA` | Páginas de un PDF escaneado que se envían como imágenes por llamada (por defecto `5`, máx. `20`) |
| `MOODLE_ASISTENCIA_MINIMA` | Porcentaje mínimo de asistencia que exige tu institución (por defecto `70`; `0` si no exige) |
| `MOODLE_OCULTAR_NO_SOPORTADAS` | `0` para mostrar también las herramientas que tu Moodle no admite (por defecto se ocultan) |
| `NTFY_TOPIC`, `NTFY_SERVER`, `NTFY_TOKEN` | Recordatorios |
| `RECORDAR_HORAS`, `INTERVALO_MIN` | Cuándo avisar (por defecto `24,3` y `60`) |
| `MOODLE_ESCRITURA` | `1` para activar el modo escritura (por defecto desactivado) |
| `MOODLE_ANONIMO` | `1` para mostrar a los compañeros como alias |
| `MOODLE_MODO_RESTRINGIDO`, `MOODLE_ACEPTO_RESPONSABILIDAD` | Modo restringido de cuestionarios (`1` y `si`, además de `MOODLE_ESCRITURA=1`); en remoto también `MOODLE_REMOTO_RESTRINGIDO=1` |
| `MOODLE_URL_<X>`, `MOODLE_TOKEN_<X>`, `MOODLE_NOMBRE_<X>`, `MOODLE_SITIO` | Moodle adicionales y el activo al arrancar |
| `RECORDAR_ASISTENCIA` | `0` para desactivar el aviso de clases |
| `MOODLE_HISTORIAL` | Archivo del historial de acciones de escritura |

Las variables de entorno tienen prioridad sobre el `.env`.

## Seguridad

- El token da acceso a tu cuenta casi como tu contraseña. **No subas el `.env`** (está en
  `.gitignore` y `.mcpbignore`) ni lo pegues en chats.
- Para revocarlo: Moodle → Preferencias → **Claves de seguridad** → restablecer la del servicio móvil.
  Si tu Moodle no muestra esa página, **cambia tu contraseña** dejando marcada la casilla "Cerrar
  sesión en todas las aplicaciones web", o pide a soporte que revoquen tus tokens.
- `leer_archivo` solo descarga archivos del Moodle configurado.
- Las entregas rechazan archivos sensibles (carpetas ocultas, `.env`, claves, credenciales, perfiles
  de navegador, datos de aplicaciones y del propio MCP), aunque un documento malicioso engañe a Claude.
- Lista cerrada de funciones de Moodle: en solo lectura no se puede enviar ninguna de escritura.
- El token se oculta en todas las salidas, errores y registros.
- Ver [SECURITY.md](SECURITY.md) y la [política de privacidad](PRIVACY.md).

## Desarrollo

```bash
npm test          # tests (sin red)
npm run probar -- ver_tarea '{"tarea":"proyecto"}'   # llama una herramienta contra tu Moodle
npm run mcpb      # genera moodle-student-bridge.mcpb para Claude Desktop
```

Versiones: al subir un tag `vX.Y.Z`, GitHub Actions publica el paquete en npm (Trusted Publishing, con
provenance) y crea la GitHub Release con el `.mcpb` adjunto. Cambios: [CHANGELOG.md](CHANGELOG.md).

¿Quieres colaborar? Lee [CONTRIBUTING.md](CONTRIBUTING.md). Licencia MIT.
