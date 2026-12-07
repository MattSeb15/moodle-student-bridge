# Roadmap

Plan surgido de comparar el proyecto con otros servidores MCP de Moodle de código abierto.
Las fases van en orden de prioridad.

## ✅ Fase 1 — Seguridad (v1.1)

- Bloqueo de archivos sensibles en las entregas: carpetas ocultas (`.ssh`, `.config`, `.git`…), `.env`,
  claves (`id_rsa`, `.pem`, `.key`, `.kdbx`…), credenciales, perfiles de navegador, datos del MCP y
  `AppData`. Se resuelven los enlaces simbólicos antes de comprobar.
- Lista cerrada de funciones de Moodle permitidas por modo. En solo lectura es imposible llamar a una
  función que escriba, y nunca se llaman funciones `view_*` (marcan actividades como vistas).
- Limpieza del token en todas las salidas, errores y registros.
- `estado_conexion`: diagnóstico del token, la versión, el modo y qué funciones admite el Moodle.
- Mensajes de error con instrucciones (token caducado, servicios web desactivados, sin conexión…).

## ✅ Fase 2 — Estudiar mejor (v1.2)

- `revisar_intento`: revisión de un cuestionario **ya terminado** (qué fallaste y por qué).
- `ver_actividad`: libros por capítulos, páginas, carpetas, etiquetas y enlaces.
- `novedades`: materiales nuevos, cambios y notas desde una fecha.
- `descargar_materiales`: todos los archivos de un curso o sección a `Descargas/<curso>/`, sin duplicar.
- Lectura de Excel (`.xlsx`).
- `buscar`: un tema en los materiales y foros de un curso.

## ✅ Fase 3 — Organización (v1.3)

- `calendario`: todos los eventos (también exámenes y clases), con exportación `.ics`.
- `resumen_notas`: el total de todas las materias en una llamada.
- `trabajos_atrasados`: lo vencido del semestre, separado en "aún se puede entregar" y "perdido".
- `ver_conversacion`: una conversación completa.

## ✅ Extra — Asistencia (v1.4)

- `asistencia`: porcentaje por materia y parcial, máximo alcanzable y faltas que aún puedes tener
  frente al umbral (80 % por defecto); sesiones abiertas para marcar.
- `preparar_asistencia` + `confirmar` (modo escritura): marcar en la sesión abierta, con verificación.
- Recordatorio ntfy antes de cada clase con asistencia.
- Usa las pantallas móviles del plugin (`tool_mobile_get_content`), restringidas a `mod_attendance`.

## ✅ Fase 4 — Experiencia (v1.5)

- Prompts MCP: `/semana`, `/preparar-examen`, `/revisar-tarea`, `/ponme-al-dia`.
- Modo anónimo opcional: los compañeros aparecen como alias.
- Varios sitios Moodle a la vez.

## Fase 5 — Grandes y opcionales

- ✅ Modo remoto (HTTP) para usarlo desde claude.ai o el celular (v1.6) — ver [REMOTO.md](REMOTO.md).
- ⏸ Exportar apuntes del curso a un vault de Obsidian (pospuesto).

## Ideas futuras

- ⏸ `crear_archivo`: que Claude genere el contenido (código, texto) y el servidor arme el archivo
  (`.zip`, `.docx`, `.pdf` simple, texto), con enlace para revisarlo y entrega directa con
  `preparar_entrega` (`generado`), sin descargar ni volver a subir. Pospuesto.

## ✅ Fase 6 — Modo restringido: cuestionarios (pruebas y demostración) (v1.8, beta)

Abrir un cuestionario, ver sus preguntas y marcar respuestas desde Claude. **Existe solo para pruebas y
para demostrar lo que el MCP es capaz de hacer.**

Diseño:

- **Desactivado por defecto.** Se activa con su propia variable, `MOODLE_MODO_RESTRINGIDO=1`, que
  además exige el modo escritura y una variable de aceptación explícita:
  `MOODLE_ACEPTO_RESPONSABILIDAD=si`.
- **Aviso de responsabilidad** visible al activarlo, en `estado_conexion` y en cada vista previa:
  > ⚠ Usar herramientas de IA en evaluaciones puede violar el reglamento de tu institución y tener
  > consecuencias académicas graves. Este modo existe solo para pruebas y demostraciones. Su uso es
  > responsabilidad total y exclusiva del estudiante; los autores no se hacen responsables.
- **La IA no resuelve (modo ciego, v1.10).** Nunca recibe el enunciado ni el texto de las opciones; solo
  la estructura del intento. Marca exactamente la letra que diga el estudiante. Las instrucciones del
  servidor le prohíben pedir que se las copien o responderlas. Riesgos aceptados en cada intento.
  Detalle en [MODO_RESTRINGIDO.md](MODO_RESTRINGIDO.md).
- **Futuro:** disponible solo para ciertos usuarios cuando exista el plan premium.
- **Confirmación en dos pasos** para iniciar un intento (consume intentos, arranca el temporizador) y
  para enviarlo (definitivo, con aviso de preguntas sin responder).
- Comprobaciones: intentos restantes, tiempo límite, contraseña o red restringida (no se esquivan),
  "navegador seguro" (si el cuestionario lo exige, no se permite).
- Todo queda en el historial.

## ✅ Compatibilidad y archivos (v1.10.1)

- Entregas en remoto con el enlace de la tarea en Moodle (modo entrega); sin página de subida propia.
- `leer_archivo`: Word en Markdown, Excel como tablas, PDF por páginas y PDFs escaneados como imágenes.
- Herramientas ocultas según lo que admite cada Moodle y guía [COMPATIBILIDAD.md](COMPATIBILIDAD.md).

## ✅ Widgets (v1.11.0)

- Vistas interactivas (MCP Apps) con aspecto de Moodle: línea de tiempo con "Entregar en Moodle", calendario del
  mes, mis cursos, participantes, calificaciones por categorías, resumen de notas, la página de una tarea,
  la asistencia (con total por promedio), panel de inicio, trabajos atrasados, página del curso, mensajes,
  anuncios y foros, notificaciones, mis grupos, archivos privados y la vista previa de las acciones preparar_*.
- Los clientes sin MCP Apps siguen recibiendo el mismo texto. Ver [WIDGETS.md](WIDGETS.md).

## Próximo

- **2.0:** servidor multiusuario (OAuth, tokens cifrados, borrar mis datos) y conexión sin F12.
