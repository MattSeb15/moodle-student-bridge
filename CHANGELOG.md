# Changelog

## 1.1.0 — 2026-11-20

Seguridad. / Security hardening.

- Las entregas rechazan archivos sensibles: carpetas ocultas (`.ssh`, `.config`, `.git`…), `.env`,
  claves y certificados, credenciales, perfiles de navegador, `AppData` y los datos del propio MCP.
  Se resuelven enlaces simbólicos y no se revela si un archivo protegido existe.
- Lista cerrada de funciones de Moodle por modo: en solo lectura ninguna función de escritura puede
  enviarse, ni siquiera por error; nunca se llaman funciones `view_*`.
- El token se oculta en todas las salidas, errores y registros (también `wstoken=` y enlaces
  `moodlemobile://`).
- Nueva herramienta `estado_conexion` (diagnóstico) y mensajes de error con instrucciones.
- `docs/ROADMAP.md` con las próximas fases.

## 1.0.0 — 2026-11-20

Primera versión estable. / First stable release.

### Lectura
- `resumen_semanal`, `proximos_vencimientos`, `listar_cursos`, `listar_tareas`, `ver_tarea`,
  `cuestionarios`, `ver_curso`, `leer_archivo` (PDF, DOCX, PPTX, HTML, imágenes), `anuncios`,
  `ver_discusion`, `notificaciones`, `mensajes`, `calificaciones`, `participantes`, `mis_grupos`,
  `quien_soy`.
- `ver_tarea` muestra la disponibilidad real de la tarea (incluidas las que no aceptan entrega en
  línea) y lee la entrega del grupo en tareas grupales.

### Modo escritura (opcional, `MOODLE_ESCRITURA=1`)
- Entregar, editar (reemplazar/agregar) y borrar entregas; mensajes privados; publicar, editar y
  borrar en foros.
- Confirmación en dos pasos con código de un solo uso (10 min) y revalidación antes de ejecutar.
- Comprobaciones: entrega en línea, apertura, corte, bloqueo, estado, calificada, tardía, grupal,
  borradores, intentos, tiempo límite, declaración, cantidad/tamaño/tipo de archivos.
- Historial local de acciones sin el token.

### Otros
- Asistente de token (`npx moodle-student-bridge-token`) para usuario/contraseña y SSO.
- Recordatorios push con ntfy (24 h y 3 h antes, notas nuevas, resumen diario) y workflow de
  GitHub Actions con registros sin datos personales.
- Extensión `.mcpb` para Claude Desktop, construida en CI en cada versión.
