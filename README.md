<div align="center">

<img src="docs/img/logo.png" alt="Moodle Student Bridge" width="320">

# 🎓 Moodle Student Bridge

**Connect Claude (or any MCP client) to your Moodle as a student.**<br>
Deadlines, assignments, rubrics, course files, grades, attendance and messages, right in the chat,<br>
with interactive Moodle-style widgets. No admin-issued API token needed.

[![npm version](https://img.shields.io/npm/v/moodle-student-bridge?color=cb3837&logo=npm)](https://www.npmjs.com/package/moodle-student-bridge)
[![npm downloads](https://img.shields.io/npm/dt/moodle-student-bridge?color=cb3837&label=downloads)](https://www.npmjs.com/package/moodle-student-bridge)
[![npm provenance](https://img.shields.io/badge/npm-provenance-2ea44f?logo=npm)](https://www.npmjs.com/package/moodle-student-bridge#provenance)
[![CI](https://github.com/MattSeb15/moodle-student-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/MattSeb15/moodle-student-bridge/actions/workflows/ci.yml)<br>
[![MCP Apps](https://img.shields.io/badge/MCP_Apps-20_widgets-6f42c1)](docs/WIDGETS.md)
[![Claude Desktop](https://img.shields.io/badge/Claude_Desktop-.mcpb-d97757)](https://github.com/MattSeb15/moodle-student-bridge/releases/latest)
[![Node](https://img.shields.io/node/v/moodle-student-bridge?color=339933&logo=node.js&logoColor=white)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

🇪🇸 [Leer en español](README.es.md) · [Install](#install) · [Widgets](#widgets) · [Tools](#tools) · [Remote mode](#use-it-from-claudeai-and-your-phone-remote-mode) · [Changelog](CHANGELOG.md)

<img src="docs/img/inicio.png" alt="Weekly summary widget: counters, overdue work, what's due with a Submit button, announcements and unread notifications" width="760">

</div>

Built for students whose university **doesn't give them an API token**. It uses the same token as the
**official Moodle mobile app** (service `moodle_mobile_app`), which any student can get with their own
account. It works with any Moodle site that has the mobile app enabled.

> Independent project, not affiliated with Moodle Pty Ltd. **Read-only by default.**
> [Write mode](#write-mode-optional) (submit, edit and delete submissions; messages; forums) must
> be enabled on purpose and always asks for confirmation.

## ✨ Highlights

- 🧩 **20 interactive widgets** ([MCP Apps](https://github.com/modelcontextprotocol/ext-apps)): timeline, month calendar, course page, gradebook, attendance, messages, forums and more, looking like Moodle but easier to read. *(1.11)*
- 📤 **Submit in Moodle** button on every pending assignment: it opens the assignment ready to upload (`action=editsubmission`), so Moodle applies its own rules. *(1.10.1)*
- 📄 **Reads course files**: PDFs page by page, **scanned PDFs as images** the AI can read, Word and Excel as Markdown with real tables, PowerPoint and HTML. *(1.10.1)*
- 🏫 **Works across universities**: it checks which functions your Moodle allows and hides the tools that wouldn't work. *(1.10.1)*
- 📱 **Use it anywhere**: Claude Desktop (one-click `.mcpb`), Claude Code, claude.ai and the Claude phone app (remote mode, one-click Render deploy), plus Gemini CLI, ChatGPT, VS Code, Cursor and other MCP clients.
- 🔒 **Safe by design**: read-only by default, two-step confirmation for every change, token scrubbed from every output, anonymous mode for classmates, and npm releases published with **provenance** from GitHub Actions.

## What you can ask

- *"What do I have due this week?"*
- *"Explain the physics project and turn the rubric into a checklist."*
- *"Read the Kepler's laws PDF from the course and summarize it."*
- *"Check my report against the rubric before I submit it."*
- *"How am I doing in Calculus? What do I need on the final?"*
- *"How many more classes can I miss in Physics?"*
- *"Who's in my group for the Calculus project?"*
- *"Submit `guide6.zip` to Guide 6."* (write mode: preview first, then confirm)

📖 **[Use cases with examples](docs/CASOS_DE_USO.md)** (Spanish).

## Install

You need a Moodle token first ([step 1](#1-get-your-token), one command). Then pick where you use it:

| Where | How | Guide |
|---|---|---|
| **Claude Desktop** | Download `moodle-student-bridge.mcpb` from the [latest release](https://github.com/MattSeb15/moodle-student-bridge/releases/latest), double-click it and paste your URL and token | [below](#2-connect-it-to-claude-or-another-mcp-client) |
| **Claude Code (plugin)** | `/plugin install moodle-student-bridge --marketplace MattSeb15/moodle-student-bridge`; it asks for your URL and token | [plugin/README.md](plugin/README.md) |
| **Claude Code (plugin, your remote server)** | `/plugin install moodle-student-bridge-remote --marketplace MattSeb15/moodle-student-bridge`; it asks for your server URL | [plugin-remoto/README.md](plugin-remoto/README.md) |
| **Claude Code** | `claude mcp add moodle-student -e MOODLE_URL=… -e MOODLE_TOKEN=… -- npx -y moodle-student-bridge` | [below](#2-connect-it-to-claude-or-another-mcp-client) |
| **claude.ai and the Claude phone app** | Deploy your own server (one click on Render) and add it as a custom connector | [docs/REMOTO.md](docs/REMOTO.md) |
| **Gemini CLI, ChatGPT, VS Code, Cursor, LM Studio, Ollama…** | Standard MCP server over stdio or HTTP | [docs/CLIENTES.md](docs/CLIENTES.md) |

## Widgets

In clients that support [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) (Claude, ChatGPT, VS Code…),
20 tools open an **interactive view inside the chat** that looks like Moodle but is easier to read: compact,
with collapsible sections, "See more" for long texts, teachers' tables drawn as real tables, light and dark
themes, and a **📤 Submit in Moodle** button where it makes sense. Other clients get the same text as before.

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/img/vencimientos.png" alt="Timeline widget"><br><sub><b>Timeline</b> · <code>proximos_vencimientos</code>: urgency in color and 📤 Submit in Moodle</sub></td>
    <td width="50%" valign="top"><img src="docs/img/calendario.png" alt="Calendar widget"><br><sub><b>Calendar</b> · <code>calendario</code>: month view with filters by type</sub></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/tarea.png" alt="Assignment widget"><br><sub><b>Assignment</b> · <code>ver_tarea</code>: dates, brief, submission status and feedback</sub></td>
    <td valign="top"><img src="docs/img/curso.png" alt="Course page widget"><br><sub><b>Course page</b> · <code>ver_curso</code>: collapsible sections, ✓ completion, rubric tables</sub></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/calificaciones.png" alt="Gradebook widget"><br><sub><b>Grades</b> · <code>calificaciones</code>: categories, weights and percentages in color</sub></td>
    <td valign="top"><img src="docs/img/asistencia.png" alt="Attendance widget"><br><sub><b>Attendance</b> · <code>asistencia</code>: per term, average total and absences left</sub></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/participantes.png" alt="Participants widget"><br><sub><b>Participants</b> · <code>participantes</code>: roles, groups, last access, search</sub></td>
    <td valign="top"><img src="docs/img/conversacion.png" alt="Conversation widget"><br><sub><b>Messages</b> · <code>ver_conversacion</code>: the conversation in bubbles</sub></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/img/vista-previa.png" alt="Write action preview widget"><br><sub><b>Preview</b> · <code>preparar_*</code>: what will happen, warnings and blocks (confirmed in the chat)</sub></td>
    <td valign="top"><img src="docs/img/resultado.png" alt="Confirmation result widget"><br><sub><b>Result</b> · <code>confirmar</code>: what was done and a link to check it in Moodle</sub><br><br><img src="docs/img/inicio-movil.png" alt="Weekly summary in dark mode on a narrow screen" width="200"><br><sub>Dark theme on a phone-sized screen</sub></td>
  </tr>
</table>

Also: weekly summary, courses, grade overview, overdue work, message list, announcements, forum discussions,
notifications, groups and private files. Widgets make no network requests (empty CSP), never write to Moodle
and never show quiz questions. Full list: [docs/WIDGETS.md](docs/WIDGETS.md).

<sub>Screenshots use sample data.</sub>

## Tools

| Tool | What it does |
|---|---|
| `resumen_semanal` | Everything pending and new in one call |
| `proximos_vencimientos` | Timeline of upcoming (and overdue) deadlines |
| `calendario` | Full calendar day by day: deadlines, quiz open/close, classes (attendance) and course/site events; .ics export or official subscription link |
| `trabajos_atrasados` | Overdue work: what you can still submit late, drafts not sent, and what's lost |
| `listar_cursos` | Courses you're enrolled in |
| `listar_tareas` | Assignments per course with due dates |
| `ver_tarea` | Brief, rubrics, attachments, submission status, rules and feedback |
| `cuestionarios` | Quiz open/close dates, time limit, attempts used and best grade |
| `ver_curso` | Course sections, resources, files and links |
| `leer_archivo` | Reads PDFs page by page (**scanned** pages go as images for the AI to read), Word as Markdown with tables, PowerPoint, Excel as tables, HTML and images |
| `anuncios` / `ver_discusion` | Teacher announcements and forum discussions |
| `notificaciones` | The notification bell: new grades, feedback, changes (never marks them as read) |
| `mensajes` | Messaging conversations |
| `ver_conversacion` | Read a full messaging conversation (never marks as read) |
| `calificaciones` | Your gradebook for a course |
| `asistencia` | Attendance per course and term: percentage, sessions taken/total, best possible, and how many more absences you can afford before dropping under the minimum (70 % by default, configurable); flags sessions open for self-marking now |
| `resumen_notas` | Total grade of every course in one call, lowest first |
| `revisar_intento` | Review a finished quiz attempt: your answers, marks and the feedback the teacher allows |
| `ver_actividad` | Read an activity: pages, books (by chapter), folders, links, labels, files |
| `novedades` | What changed since N hours ago: new/updated materials, assignments, grades, forums |
| `descargar_materiales` | Download a course's (or section's) files to Downloads, skipping what you already have |
| `buscar` | Search a course's sections, activities, files and forums; optionally inside PDFs/Office files |
| `participantes` | Teachers and classmates with role and last access; filter by your group, name or role |
| `mis_grupos` | Your groups in each course and their members |
| `archivos_privados` | Your Moodle private files (you can submit from there) |
| `quien_soy` | Shows which account is connected |
| `estado_conexion` | Diagnostics: token, Moodle version, mode and which features your Moodle supports |

Courses and assignments can be referenced by id or by part of their name (`"physics"`, `"guide 6"`).
The tool names are in Spanish, but the assistant understands requests in any language.

## Quick commands

Prompts that combine several tools. In Claude they show up as shortcuts:

| Command | What it does |
|---|---|
| `/semana` | Week plan: deadlines, quizzes, classes, attendance alerts and priorities |
| `/como-voy` | Grades, attendance and overdue work per course, with what to fix first |
| `/ponme-al-dia` | What changed in the last N hours (default 72) |
| `/preparar-examen` | Study guide, your weak spots from past attempts and a practice quiz |
| `/revisar-tarea` | Checks your work against the brief and rubric before submitting (never submits) |

## 1. Get your token

```bash
npx moodle-student-bridge-token
```

The assistant asks how you sign in to Moodle:

- **Moodle username and password**: it gets the token directly.
- **Microsoft / Google / SSO**: it gives you a `launch.php` link. Open it while signed in, with
  DevTools open (F12 → Network), copy the `moodlemobile://token=...` redirect and paste it.

It checks the token and saves it to `.env`:

```
MOODLE_URL=https://moodle.your-university.edu
MOODLE_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
MOODLE_TZ=America/Guayaquil   # optional
```

## 2. Connect it to Claude (or another MCP client)

It's a standard MCP server: it also works with **Gemini CLI, ChatGPT, VS Code Copilot, Cursor,
LM Studio, Open WebUI / Ollama, Codex CLI** and others. Setup for each one (Spanish):
[docs/CLIENTES.md](docs/CLIENTES.md). Claude remains the primary, most tested client.

Each university enables different functions: the Bridge hides only what your Moodle doesn't support.
Tested schools and how to report yours (Spanish): [docs/COMPATIBILIDAD.md](docs/COMPATIBILIDAD.md).


**Claude Desktop (easiest):** download `moodle-student-bridge.mcpb` from the
[latest release](https://github.com/MattSeb15/moodle-student-bridge/releases/latest), double-click it
and paste your URL and token into the form.

**Claude Code:**

```bash
claude mcp add moodle-student --scope user \
  -e MOODLE_URL=https://moodle.your-university.edu -e MOODLE_TOKEN=your_token \
  -- npx -y moodle-student-bridge
```

**From source:**

```bash
git clone https://github.com/MattSeb15/moodle-student-bridge.git
cd moodle-student-bridge && npm install
npm run token     # creates .env
npm run probar    # smoke test: your user and what's due this week
claude mcp add moodle-student --scope user -- node /path/to/moodle-student-bridge/src/index.js
```

## Use it from claude.ai and your phone (remote mode)

Run it as a web server and add it to claude.ai as a **custom connector**: it then works in the browser
and in the Claude mobile app.

```bash
npx moodle-student-bridge --http --nueva-clave   # generate MOODLE_REMOTO_CLAVE
npm run remoto                                   # + a tunnel, or deploy the Dockerfile
```

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/MattSeb15/moodle-student-bridge)

When the token expires, ask Claude to *"connect Moodle"* and renew it from a page on your server (Microsoft
or Google sign-in supported). Connector URL: `https://your-domain/mcp/<MOODLE_REMOTO_CLAVE>`. Your Moodle token stays on your server.
Downloads work through **temporary links in the chat** (single files or a ZIP). To submit, Claude gives
you the assignment's 📤 link in Moodle, opened ready for you to upload your file. Read-only by default; in remote mode, write mode needs **both**
`MOODLE_ESCRITURA=1` and `MOODLE_REMOTO_ESCRITURA=1`. Full guide (Spanish): [docs/REMOTO.md](docs/REMOTO.md).

## Write mode (optional)

Set `MOODLE_ESCRITURA=1` (or tick *Enable write mode* in Claude Desktop) to get tools that **change**
your Moodle:

| Tool | Prepares |
|---|---|
| `preparar_entrega` | Submit or **edit** an assignment: local files, private files (`privados`) and/or online text; `reemplazar` (replace) or `agregar` (add). In remote mode, files are uploaded in Moodle through the 📤 link from `ver_tarea` |
| `preparar_borrado_entrega` | **Delete** your submission |
| `preparar_mensaje` | Private message (`"yo"` = your personal notes, a conversation id or a name) |
| `preparar_publicacion_foro` | Reply to a discussion or start a new one |
| `preparar_edicion_foro` / `preparar_borrado_foro` | Edit or delete one of your forum posts |
| `preparar_asistencia` | Self-mark attendance in a session that is open **now** (Present by default) |
| `confirmar` | Runs a prepared action using its code |
| `historial_acciones` | Log of what was executed from your machine |

**Always two steps:**

1. `preparar_*` **only reads and checks**. It returns a summary of exactly what will happen and a
   confirmation code (6 characters, single use, expires in 10 minutes). If something blocks the
   action, no code is issued.
2. `confirmar` **re-checks everything with fresh data** and only then executes. If anything changed
   (for example, the assignment closed), it cancels without sending anything.

**Checks before a submission:**

- Whether the assignment **accepts online submissions** at all (some are "open" but handed in class).
- Whether it has **opened yet**, passed the **cut-off date**, was **locked** by the teacher, or Moodle
  no longer **allows editing** (e.g. already submitted for grading with drafts enabled).
- **Current status** (not submitted / draft / submitted / reopened) and whether it's **already graded**.
- **Late submission** warning if the due date has passed.
- **Group submission**: warns that it affects the whole group; blocks if a group is required and you have none.
- **Drafts**: whether saving submits right away, and that you can't edit after submitting for grading.
- **Attempts**: current attempt, maximum and how attempts are reopened.
- **Time limit**: warns that confirming starts the timer.
- **Submission statement**: shows it and requires acceptance.
- **Files**: maximum count, size, allowed types (including groups like `archive` or `document`),
  empty or duplicate files, and which current files will be **removed**.

The log is stored in `~/.moodle-student-bridge/historial.jsonl` (configurable with `MOODLE_HISTORIAL`)
and never contains the token.

## ⚠ Restricted mode: quizzes (development and demo only)

> **Warning:** using AI tools during assessments may break your institution's rules and have serious academic
> consequences. This mode exists **only for development, research and demonstrating** what the MCP can do, and
> it is designed so the AI does **not** help you answer. **Its use is the student's sole responsibility**; the
> authors accept no liability. Read the risks in [docs/MODO_RESTRINGIDO.md](docs/MODO_RESTRINGIDO.md) first.

Lets you open a quiz, navigate the attempt, **mark the letter you say** and submit it. **Off by default**, with
several barriers: three keys (`MOODLE_MODO_RESTRINGIDO=1`, `MOODLE_ESCRITURA=1`,
`MOODLE_ACEPTO_RESPONSABILIDAD=si`; on the remote server also `MOODLE_REMOTO_ESCRITURA=1` and `MOODLE_REMOTO_RESTRINGIDO=1`), **blind mode** (the AI never receives the question or option text, only numbers, types and letters;
you read the questions in Moodle), explicit acceptance of the risks before every attempt, Safe Exam Browser / secure window quizzes are blocked, only the teacher-given
password can be used, and starting or submitting an attempt needs a confirmation code. Status: **beta**.

To **study**, use `revisar_intento` on finished attempts instead.

## 3. Phone reminders (optional)

Uses [ntfy](https://ntfy.sh): free, no account needed.

1. Install the **ntfy** app (Android/iOS) and subscribe to a topic with a **long, hard-to-guess** name
   (e.g. `moodle-ana-8f3k2q9z`). Anyone who knows the name can read the notifications.
2. Choose where it runs:
   - **In the cloud with GitHub Actions** (works with your PC off): fork this repo, add the secrets
     `MOODLE_URL`, `MOODLE_TOKEN` and `NTFY_TOPIC` under *Settings → Secrets and variables → Actions*,
     then enable workflows in the *Actions* tab (they're disabled on forks). `recordatorios.yml` runs
     hourly and sends a daily summary at 07:00 Ecuador time (change the `cron`). Secrets are
     encrypted and logs only show how many reminders were sent, never their content, so the fork can
     be public.
   - **On your PC**: schedule `node src/recordar.js` hourly and `node src/recordar.js --resumen` once
     a day (Windows Task Scheduler or `cron`).
3. Dry run without sending: `npm run recordar -- --prueba`.

You get:

- ⏰ A reminder **24 h** and another **3 h** before each pending deadline (`RECORDAR_HORAS=24,3`).
- 📝 A notification when a **grade or feedback** is published.
- 📍 A heads-up before a **class with attendance** starts, so you don't miss the self-marking window (`RECORDAR_ASISTENCIA=0` to turn off).
- 📚 A **daily summary** of the week's deadlines.

Once you submit something, it stops reminding you.

Privacy: reminder contents (assignment and course names) go through the ntfy server. You can use your
own server with `NTFY_SERVER` and `NTFY_TOKEN`.

## Multiple Moodle sites

Add more sites to `.env` with a suffix (or run `npm run token -- --perfil institute`):

```
MOODLE_URL=https://moodle.university.edu
MOODLE_TOKEN=...
MOODLE_NOMBRE=university          # optional (default "principal")
MOODLE_URL_INST=https://moodle.institute.edu
MOODLE_TOKEN_INST=...
MOODLE_NOMBRE_INST=institute
```

Then use `sitios` and `cambiar_sitio`. One site is active at a time; pending write actions are discarded when you switch.

## Anonymous mode

With `MOODLE_ANONIMO=1`, classmates appear to the AI as stable aliases (`Estudiante-7KQ2`): their names
(in several forms) and emails are replaced in **every** tool output, including forum posts and messages.
Teachers and you are not changed. You can still message someone by alias. If the alias list can't be
loaded, tools return an error instead of leaking names. It's best effort: a first name alone or a
nickname inside a post isn't replaced.

## Environment variables

| Variable | Purpose |
|---|---|
| `MOODLE_URL`, `MOODLE_TOKEN` | Required |
| `MOODLE_TZ` | Time zone for dates (defaults to the system's) |
| `MOODLE_DESCARGAS` | Download folder (default `~/Downloads/moodle-student-bridge`) |
| `MOODLE_PAGINAS_POR_LECTURA` | Pages of a scanned PDF sent as images per call (default `5`, max `20`) |
| `MOODLE_ASISTENCIA_MINIMA` | Minimum attendance percentage your institution requires (default `70`; `0` if there is none) |
| `MOODLE_OCULTAR_NO_SOPORTADAS` | `0` to also show tools your Moodle doesn't support (hidden by default) |
| `MOODLE_ESCRITURA` | `1` to enable write mode (off by default) |
| `MOODLE_ANONIMO` | `1` to show classmates as aliases |
| `MOODLE_MODO_RESTRINGIDO`, `MOODLE_ACEPTO_RESPONSABILIDAD` | Restricted quiz mode (`1` and `si`, plus `MOODLE_ESCRITURA=1`); remotely also `MOODLE_REMOTO_RESTRINGIDO=1` |
| `MOODLE_URL_<X>`, `MOODLE_TOKEN_<X>`, `MOODLE_NOMBRE_<X>`, `MOODLE_SITIO` | Extra Moodle sites and the one active at start |
| `RECORDAR_ASISTENCIA` | `0` to turn off class reminders |
| `MOODLE_HISTORIAL` | Write-action log file |
| `NTFY_TOPIC`, `NTFY_SERVER`, `NTFY_TOKEN` | Reminders |
| `RECORDAR_HORAS`, `INTERVALO_MIN` | When to remind (default `24,3` and `60`) |

Environment variables take precedence over `.env`.

## Security

- The token grants access to your account almost like your password. **Never commit `.env`** (it's in
  `.gitignore` and `.mcpbignore`) and never paste the token in chats or issues.
- To revoke it: Moodle → Preferences → **Security keys** → reset the mobile service key. If your Moodle
  doesn't show that page, **change your password** with "Log out of all web apps" checked, or ask
  support to revoke your tokens.
- `leer_archivo` only downloads files from the configured Moodle site.
- Submissions refuse sensitive local files (hidden folders, `.env`, keys, credentials, browser
  profiles, app data, the MCP's own files), even if Claude is tricked by a malicious document.
- A closed allowlist of Moodle functions: in read-only mode no write function can be sent at all.
- The token is scrubbed from every tool output, error and log.
- See [SECURITY.md](SECURITY.md) and the [privacy policy](PRIVACY.md).

## Development

```bash
npm test          # tests (no network, mocked Moodle)
npm run probar -- ver_tarea '{"tarea":"project"}'   # call one tool against your Moodle
npm run mcpb      # build moodle-student-bridge.mcpb for Claude Desktop
```

Releases: pushing a `vX.Y.Z` tag publishes the package to npm from GitHub Actions (Trusted Publishing, with
provenance) and creates the GitHub Release with the `.mcpb` attached. Changes: [CHANGELOG.md](CHANGELOG.md) (Spanish).

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). MIT license.
