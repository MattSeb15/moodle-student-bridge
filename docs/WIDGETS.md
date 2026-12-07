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
| `asistencia` | Barra por parcial con la línea del mínimo (`MOODLE_ASISTENCIA_MINIMA`, 70 % por defecto), faltas que quedan y sesiones abiertas para marcar |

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
- Ningún widget responde ni muestra preguntas de cuestionarios: solo sus fechas.
