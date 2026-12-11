# Privacy Policy · Política de privacidad

_Last updated / Última actualización: 2026-12-10_

Moodle Student Bridge is an open-source MCP server maintained by MattSeb15. It has no backend run by the author: it runs on your own computer (Claude Desktop extension, Claude plugin, `npx`) or on a server you deploy yourself (for example, your own Render service).

[Español más abajo](#español)

## English

### What data it handles

- **Your Moodle URL and your personal mobile-app token.** You enter them; the bridge uses them only to call your own Moodle's web-service API.
- **Data from your Moodle account**, read on demand when the AI assistant calls a tool: courses, assignments, deadlines, grades, attendance, forum posts, messages, notifications, participants, files and quiz information.
- **Actions you confirm** in write mode (submissions, messages, forum posts, attendance). Each one needs an explicit confirmation code.

### Where it goes

- **To your Moodle site**, to read data and perform the actions you confirm.
- **To the AI client you use** (for example Claude), as tool results, so the assistant can answer you. That client's own privacy policy applies to your conversations. With anonymous mode on, classmates appear as aliases (`Estudiante-XXXX`) instead of their names.
- **Nowhere else.** The bridge has no analytics or telemetry, and the author receives no data. The only optional exception is push reminders (`moodle-student-bridge-remind`), which send deadline and course names to the ntfy server you configure (default `https://ntfy.sh`) only if you set them up.

### What is stored, and for how long

- **Local mode (your computer):** the token stays in your client's settings (marked as sensitive in the extension and the plugin). A local history of executed write actions, without the token, is kept in `~/.moodle-student-bridge/historial.jsonl` until you delete it. Materials you download go to your Downloads folder.
- **Remote mode (a server you deploy):** the token is stored where you choose: only in memory, in a `token.json` file with permissions 600 (`MOODLE_DATOS`), or as an environment variable of your own Render service. Short-lived links (download, connect) expire after minutes and are single-use. Moodle responses for courses and course structure are cached in memory for up to 5 minutes.
- Nothing is sold or shared with third parties.

### Deleting your data

Uninstall the extension or plugin, delete `~/.moodle-student-bridge/`, and revoke the token in Moodle (Preferences → Security keys). For a remote deployment, delete the service and its stored token.

### Contact

Open an issue at <https://github.com/MattSeb15/moodle-student-bridge/issues>. For security reports, follow [SECURITY.md](SECURITY.md).

## Español

### Qué datos maneja

- **La URL de tu Moodle y tu token personal de la app móvil.** Los introduces tú; el Bridge solo los usa para llamar a la API de servicios web de tu propio Moodle.
- **Datos de tu cuenta de Moodle**, leídos cuando el asistente usa una herramienta: cursos, tareas, vencimientos, notas, asistencia, foros, mensajes, notificaciones, participantes, archivos e información de cuestionarios.
- **Acciones que confirmas** en modo escritura (entregas, mensajes, foros, asistencia). Cada una exige un código de confirmación explícito.

### A dónde van

- **A tu sitio Moodle**, para leer datos y hacer las acciones que confirmas.
- **Al cliente de IA que uses** (por ejemplo Claude), como resultado de las herramientas, para que el asistente te responda. Para tus conversaciones aplica la política de privacidad de ese cliente. Con el modo anónimo, los compañeros aparecen como alias (`Estudiante-XXXX`) en lugar de sus nombres.
- **A ningún otro sitio.** El Bridge no tiene analíticas ni telemetría y el autor no recibe ningún dato. La única excepción opcional son los recordatorios push (`moodle-student-bridge-remind`), que envían los nombres de los vencimientos y cursos al servidor ntfy que configures (por defecto `https://ntfy.sh`), solo si los activas.

### Qué se guarda y cuánto tiempo

- **Modo local (tu computadora):** el token queda en la configuración de tu cliente (marcado como sensible en la extensión y en el plugin). Un historial local de las acciones de escritura ejecutadas, sin el token, se guarda en `~/.moodle-student-bridge/historial.jsonl` hasta que lo borres. Los materiales que descargas van a tu carpeta de Descargas.
- **Modo remoto (un servidor que despliegas tú):** el token se guarda donde elijas: solo en memoria, en un archivo `token.json` con permisos 600 (`MOODLE_DATOS`) o como variable de entorno de tu propio servicio en Render. Los enlaces temporales (descarga, conexión) caducan en minutos y son de un solo uso. Las respuestas de Moodle sobre cursos y estructura se guardan en memoria hasta 5 minutos.
- No se vende ni se comparte nada con terceros.

### Borrar tus datos

Desinstala la extensión o el plugin, borra `~/.moodle-student-bridge/` y revoca el token en Moodle (Preferencias → Claves de seguridad). En un despliegue remoto, borra el servicio y su token guardado.

### Contacto

Abre un issue en <https://github.com/MattSeb15/moodle-student-bridge/issues>. Para reportes de seguridad, sigue [SECURITY.md](SECURITY.md).
