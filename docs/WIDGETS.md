# Widgets (MCP Apps)

Desde la versión 1.11.0, algunas herramientas muestran una **vista interactiva** dentro del chat, con un
aspecto parecido al de Moodle. Usan la extensión oficial [MCP Apps](https://github.com/modelcontextprotocol/ext-apps).

| Herramienta | Widget |
| --- | --- |
| `proximos_vencimientos` | Línea de tiempo por día, con la urgencia en color y **📤 Entregar en Moodle** |
| `calendario` | Vista del mes con filtros por tipo (agenda por días en pantallas angostas) |
| `listar_cursos` | Tarjetas de cursos con progreso y búsqueda |
| `participantes` | Tabla con roles, grupos y último acceso, búsqueda y filtro por rol |
| `calificaciones` | Informe por categorías plegables y retroalimentación plegada |
| `resumen_notas` | Todas las materias, de la nota más baja a la más alta |
| `ver_tarea` | Fechas, enunciado, estado de la entrega y comentario del profesor |
| `asistencia` | Una columna por asistencia (parcial) y una de **Total (promedio)** con Cumple / Por debajo / No alcanza; barra con la línea del mínimo (`MOODLE_ASISTENCIA_MINIMA`, 70 % por defecto; 0 si tu institución no exige mínimo), faltas que quedan y sesiones abiertas para marcar |
| `resumen_semanal` | Panel de inicio: contadores, vencidas, por entregar (con **📤 Entregar**), anuncios y notificaciones sin leer |
| `trabajos_atrasados` | Lo que aún puedes entregar, borradores sin enviar, lo que ya cerró y cuestionarios sin intento |
| `ver_curso` | La página del curso: secciones plegables, actividades con icono, ✓ de completado, archivos y búsqueda |
| `mensajes` | Lista de conversaciones con los no leídos |
| `ver_conversacion` | La conversación en burbujas, agrupada por día |
| `anuncios` | Anuncios recientes con filtro por curso |
| `ver_discusion` | La discusión del foro con las respuestas anidadas y adjuntos |
| `notificaciones` | La campana de Moodle: no leídas marcadas y filtro "Solo sin leer" |
| `mis_grupos` | Tus grupos por curso, con sus integrantes |
| `archivos_privados` | Tus archivos privados por carpeta, con búsqueda y orden (recientes, nombre, tamaño) |
| `confirmar` | Resultado de la acción, con el botón para comprobarla en Moodle (la entrega, la conversación, el mensaje del foro o la asistencia) |
| `preparar_*` | **Vista previa** de la acción (qué quedará, avisos y bloqueos). No tiene botón de confirmar: se confirma siempre en el chat, y el código de confirmación no llega al widget |

## Qué clientes los muestran

Los que soportan MCP Apps (por ejemplo Claude, ChatGPT y VS Code). En los demás no cambia nada: la
herramienta devuelve el mismo texto de siempre, y el asistente también lo recibe.

## Privacidad y seguridad

- El widget no hace peticiones de red: su política de seguridad (CSP) no permite ningún dominio. Todo lo
  que muestra llega en el resultado de la herramienta.
- Esos datos pasan por el mismo filtro que el texto: nunca llevan el token y, en modo anónimo, los
  compañeros aparecen con su alias.
- Los botones abren Moodle en el navegador, con la sesión del propio estudiante. Para entregar, el
  estudiante sube el archivo en Moodle.
- Ningún widget responde ni muestra preguntas de cuestionarios: solo sus fechas. El modo restringido no
  tiene widgets.
- Ningún widget escribe en Moodle. Las acciones (entregar, enviar un mensaje, publicar en un foro…) se
  siguen confirmando en el chat.
