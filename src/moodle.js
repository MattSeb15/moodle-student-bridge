// Cliente mínimo para la API REST de Moodle usando el token de la app móvil
// (servicio "moodle_mobile_app"). No necesita permisos de administrador:
// cada estudiante usa su propio token.

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { limpiarSecretos, motivoFuncionNoPermitida } from "./seguridad.js";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Carga variables de un .env (cwd o carpeta del proyecto) sin pisar las existentes. */
export function cargarEnv() {
  for (const ruta of [join(process.cwd(), ".env"), join(RAIZ, ".env")]) {
    if (!existsSync(ruta)) continue;
    for (const linea of readFileSync(ruta, "utf8").split(/\r?\n/)) {
      const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

export class MoodleError extends Error {
  constructor(mensaje, codigo) {
    super(mensaje);
    this.codigo = codigo;
  }
}

/** Convierte un objeto anidado al formato de formulario de Moodle: a[0][b]=1 */
export function aplanar(obj, prefijo = "", salida = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const clave = prefijo ? `${prefijo}[${k}]` : k;
    if (typeof v === "object") aplanar(v, clave, salida);
    else salida.append(clave, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  }
  return salida;
}

export class Moodle {
  /** @param escritura  si es false, cualquier función que modifique Moodle se rechaza antes de enviarse. */
  constructor({ url, token, escritura = false, restringido = false }) {
    if (!url || !token) {
      throw new MoodleError(
        "Faltan MOODLE_URL y/o MOODLE_TOKEN. Configúralos en el .env o en las variables de entorno del MCP.",
        "config",
      );
    }
    this.url = url.replace(/\/+$/, "");
    this.token = token;
    this.escritura = !!escritura;
    this.restringido = !!restringido;
    this._sitio = null;
    this._cache = new Map();
  }

  async llamar(funcion, params = {}) {
    const motivo = motivoFuncionNoPermitida(funcion, { escritura: this.escritura, restringido: this.restringido, params });
    if (motivo) throw new MoodleError(`Bloqueado por seguridad: ${motivo}`, "no_permitida");
    const cuerpo = aplanar({ ...params, wstoken: this.token, wsfunction: funcion, moodlewsrestformat: "json" });
    const res = await fetch(`${this.url}/webservice/rest/server.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: cuerpo,
    });
    if (!res.ok) throw new MoodleError(`HTTP ${res.status} al llamar ${funcion}`, "http");
    const datos = await res.json();
    if (datos && typeof datos === "object" && "exception" in datos) {
      const e = new MoodleError(limpiarSecretos(`${funcion}: ${datos.message} (${datos.errorcode})`, [this.token]), datos.errorcode);
      e.funcion = funcion;
      throw e;
    }
    return datos;
  }

  /**
   * Igual que llamar() pero guarda el resultado unos minutos, en memoria y por usuario (cada token tiene
   * su propia instancia). Solo se usa para datos que cambian poco: cursos, estructura del curso, foros,
   * definición de tareas y cuestionarios, participantes y grupos. Notas, entregas, mensajes y
   * notificaciones se piden siempre en vivo. Se vacía después de cualquier acción de escritura.
   */
  async llamarCache(funcion, params = {}, ttlMs = 5 * 60_000) {
    const clave = funcion + JSON.stringify(params);
    const hit = this._cache.get(clave);
    if (hit && hit.expira > Date.now()) return hit.valor;
    const valor = await this.llamar(funcion, params);
    this._cache.set(clave, { valor, expira: Date.now() + ttlMs });
    return valor;
  }

  limpiarCache() {
    this._cache.clear();
  }

  async sitio() {
    this._sitio ??= await this.llamar("core_webservice_get_site_info");
    return this._sitio;
  }

  async cursos() {
    const { userid } = await this.sitio();
    return this.llamarCache("core_enrol_get_users_courses", { userid });
  }

  /** Todas las tareas (mod_assign) de los cursos indicados o de todos. */
  async tareas(cursoIds) {
    const ids = cursoIds?.length ? cursoIds : (await this.cursos()).map((c) => c.id);
    const r = await this.llamarCache("mod_assign_get_assignments", { courseids: ids });
    return r.courses.flatMap((c) =>
      c.assignments.map((a) => ({ ...a, curso: c.fullname, cursoCorto: c.shortname, cursoId: c.id })),
    );
  }

  /** Actividades con fecha (tareas, cuestionarios, foros…) entre ahora-atras y ahora+adelante (segundos). */
  async vencimientos({ adelante = 14 * 86400, atras = 0 } = {}) {
    const ahora = Math.floor(Date.now() / 1000);
    const r = await this.llamar("core_calendar_get_action_events_by_timesort", {
      timesortfrom: ahora - atras,
      timesortto: ahora + adelante,
      limitnum: 50,
    });
    return r.events;
  }

  /** Notificaciones de la campana (más nuevas primero). No las marca como leídas. */
  async notificaciones(limite = 20) {
    const { userid } = await this.sitio();
    return this.llamar("message_popup_get_popup_notifications", { useridto: userid, newestfirst: 1, limit: limite, offset: 0 });
  }

  /** Conversaciones de mensajería con su último mensaje. */
  async conversaciones(limite = 10) {
    const { userid } = await this.sitio();
    const r = await this.llamar("core_message_get_conversations", { userid, limitnum: limite });
    return r.conversations;
  }

  async foros(cursoIds) {
    const ids = cursoIds?.length ? cursoIds : (await this.cursos()).map((c) => c.id);
    return this.llamarCache("mod_forum_get_forums_by_courses", { courseids: ids });
  }

  /** Discusiones de los foros indicados creadas o modificadas desde `desde` (timestamp). */
  async discusiones(foros, { desde = 0, porForo = 10 } = {}) {
    const cursos = new Map((await this.cursos()).map((c) => [c.id, c]));
    const listas = await Promise.all(
      foros
        .filter((f) => f.numdiscussions !== 0)
        .map(async (f) => {
          const r = await this.llamar("mod_forum_get_forum_discussions", { forumid: f.id, sortorder: 1, page: 0, perpage: porForo });
          return r.discussions
            .filter((d) => Math.max(d.created ?? 0, d.timemodified ?? 0) >= desde)
            .map((d) => ({ ...d, foro: f.name, foroTipo: f.type, curso: cursos.get(f.course)?.fullname ?? `curso ${f.course}` }));
        }),
    );
    return listas.flat().sort((a, b) => Math.max(b.created, b.timemodified) - Math.max(a.created, a.timemodified));
  }

  async cuestionarios(cursoIds) {
    const ids = cursoIds?.length ? cursoIds : (await this.cursos()).map((c) => c.id);
    const cursos = new Map((await this.cursos()).map((c) => [c.id, c]));
    const r = await this.llamarCache("mod_quiz_get_quizzes_by_courses", { courseids: ids });
    return r.quizzes.map((q) => ({ ...q, curso: cursos.get(q.course)?.fullname ?? `curso ${q.course}` }));
  }

  /** Intentos y mejor nota de un cuestionario (si falla alguna llamada, devuelve lo que pudo). */
  async estadoCuestionario(quizid) {
    const [intentos, mejor] = await Promise.all([
      this.llamar("mod_quiz_get_user_quiz_attempts", { quizid, status: "all" }).then((r) => r.attempts).catch(() => null),
      this.llamar("mod_quiz_get_user_best_grade", { quizid }).catch(() => null),
    ]);
    return { intentos, mejor };
  }

  /** Participantes de un curso (opcionalmente de un grupo). Un estudiante solo puede pedir sus propios grupos. */
  async participantes(courseid, groupid) {
    const options = [{ name: "userfields", value: "id,fullname,firstname,lastname,email,lastcourseaccess,roles,groups" }];
    if (groupid) options.push({ name: "groupid", value: groupid });
    return this.llamarCache("core_enrol_get_enrolled_users", { courseid, options });
  }

  /** Mis grupos en un curso. */
  async misGrupos(courseid) {
    const { userid } = await this.sitio();
    const r = await this.llamarCache("core_group_get_course_user_groups", { courseid, userid });
    return r.groups;
  }

  /** Nombres de todos los grupos visibles del curso (sin integrantes). */
  async gruposDelCurso(courseid) {
    const r = await this.llamarCache("core_group_get_groups_for_selector", { courseid }).catch(() => ({ groups: [] }));
    return r.groups.filter((g) => Number(g.id) > 0).map((g) => ({ id: Number(g.id), name: g.name }));
  }

  /** Página de la tarea en Moodle abierta en modo "agregar/editar entrega": el estudiante sube ahí su archivo. */
  enlaceEntrega(cmid) {
    return `${this.url}/mod/assign/view.php?id=${cmid}&action=editsubmission`;
  }

  /** URL de archivo con token (pluginfile → webservice/pluginfile). */
  urlArchivo(fileurl) {
    const u = new URL(fileurl.replace("/pluginfile.php", "/webservice/pluginfile.php").replace("/webservice/webservice/", "/webservice/"));
    // El token solo viaja a este Moodle: nunca a un enlace externo (módulos URL, enlaces en textos…).
    if (u.origin !== new URL(this.url).origin || !u.pathname.includes("/pluginfile.php"))
      throw new MoodleError("Bloqueado por seguridad: solo se descargan archivos del propio Moodle.", "no_permitida");
    u.searchParams.set("token", this.token);
    return u;
  }

  /** Pantalla móvil de un plugin (la misma que usa la app oficial). Lista cerrada en seguridad.js. */
  async contenidoMovil(component, method, args = {}) {
    return this.llamar("tool_mobile_get_content", {
      component,
      method,
      args: Object.entries(args).map(([name, value]) => ({ name, value: String(value) })),
    });
  }

  /** Archivos privados del usuario ("Mis archivos privados" en Moodle), recorriendo carpetas. */
  async archivosPrivados(ruta = "/", profundidad = 0) {
    const { userid } = await this.sitio();
    const r = await this.llamar("core_files_get_files", {
      contextid: -1, component: "user", filearea: "private", itemid: 0, filepath: ruta, filename: "", contextlevel: "user", instanceid: userid,
    });
    const salida = [];
    for (const f of r.files ?? []) {
      if (f.isdir) {
        if (profundidad < 3 && f.filepath !== ruta) salida.push(...(await this.archivosPrivados(f.filepath, profundidad + 1)));
      } else salida.push({ ...f, fileurl: f.url, ruta: `${f.filepath}${f.filename}` });
    }
    return salida;
  }

  /** Secciones y módulos de un curso (con caché). */
  async contenidosCurso(courseid) {
    return this.llamarCache("core_course_get_contents", { courseid });
  }

  /** Descarga un archivo de Moodle a memoria (sin guardarlo en disco). */
  async bajar(fileurl) {
    const res = await fetch(this.urlArchivo(fileurl));
    if (!res.ok) throw new MoodleError(`HTTP ${res.status} al descargar el archivo`, "http");
    if ((res.headers.get("content-type") ?? "").includes("application/json")) {
      const err = await res.json();
      throw new MoodleError(`No se pudo descargar: ${err.error ?? err.message ?? JSON.stringify(err)}`, err.errorcode);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  /**
   * Sube archivos al área de borrador privada del usuario (nadie más la ve).
   * Devuelve el itemid del borrador, que luego se adjunta a una entrega o publicación.
   */
  async subirBorrador(archivos, itemid = 0) {
    if (!this.escritura) throw new MoodleError("Bloqueado por seguridad: subir archivos requiere el modo escritura.", "no_permitida");
    for (const { nombre, datos } of archivos) {
      const form = new FormData();
      form.append("token", this.token);
      form.append("filearea", "draft");
      form.append("itemid", String(itemid));
      form.append("filepath", "/");
      form.append("file_1", new Blob([datos]), nombre);
      const res = await fetch(`${this.url}/webservice/upload.php`, { method: "POST", body: form });
      if (!res.ok) throw new MoodleError(`HTTP ${res.status} al subir ${nombre}`, "http");
      const r = await res.json();
      if (!Array.isArray(r) || r.error) throw new MoodleError(`No se pudo subir ${nombre}: ${r.error ?? JSON.stringify(r)}`, r.errorcode ?? "upload");
      itemid = r[0].itemid;
    }
    return itemid;
  }

  async descargar(fileurl, nombre) {
    const res = await fetch(this.urlArchivo(fileurl));
    if (!res.ok) throw new MoodleError(`HTTP ${res.status} al descargar el archivo`, "http");
    const tipo = res.headers.get("content-type") ?? "";
    if (tipo.includes("application/json")) {
      const err = await res.json();
      throw new MoodleError(`No se pudo descargar: ${err.error ?? err.message ?? JSON.stringify(err)}`, err.errorcode);
    }
    const datos = Buffer.from(await res.arrayBuffer());
    const carpeta = process.env.MOODLE_DESCARGAS || join(homedir(), "Downloads", "moodle-student-bridge");
    await mkdir(carpeta, { recursive: true });
    const archivo = (nombre ?? decodeURIComponent(new URL(fileurl).pathname.split("/").pop() || "archivo"))
      .replace(/[<>:"/\\|?*]/g, "_");
    const ruta = join(carpeta, archivo);
    await writeFile(ruta, datos);
    return { ruta, tipo, datos };
  }
}

// ---------- utilidades de formato ----------

const TZ = () => process.env.MOODLE_TZ || undefined;

export function fecha(ts) {
  if (!ts) return "sin fecha";
  return new Date(ts * 1000).toLocaleString("es", {
    timeZone: TZ(),
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function faltan(ts) {
  if (!ts) return "";
  const min = Math.round((ts * 1000 - Date.now()) / 60_000);
  const abs = Math.abs(min);
  const txt = abs < 60 ? `${abs} min` : abs < 48 * 60 ? `${Math.round(abs / 60)} h` : `${Math.round(abs / 1440)} días`;
  return min >= 0 ? `faltan ${txt}` : `venció hace ${txt}`;
}

/** "hace 13 h", "hace 4 días", "nunca" */
export function hace(ts, ahora = Date.now() / 1000) {
  if (!ts) return "nunca";
  const min = Math.max(0, Math.round((ahora - ts) / 60));
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  if (min < 48 * 60) return `hace ${Math.round(min / 60)} h`;
  return `hace ${Math.round(min / 1440)} días`;
}

const ROLES = {
  editingteacher: "Profesor",
  teacher: "Profesor (sin edición)",
  student: "Estudiante",
  manager: "Gestor",
  guest: "Invitado",
};
export const nombreRol = (r) => r.name || ROLES[r.shortname] || r.shortname;
export const esProfesor = (u) => (u.roles ?? []).some((r) => /teacher|manager/.test(r.shortname));

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", uuml: "ü", iquest: "¿", iexcl: "¡", ndash: "–", mdash: "—", laquo: "«", raquo: "»", hellip: "…", deg: "°", ordm: "º", ordf: "ª" };

/** HTML → texto legible (listas, tablas y párrafos conservan su forma básica). */
export function htmlATexto(html = "") {
  return html
    .replace(/\r/g, "")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    // celdas de tabla en una sola línea: "a | b | c"
    .replace(/<(td|th)[^>]*>([\s\S]*?)<\/\1>\s*/gi, (_, __, c) => `${c.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()} | `)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|tr|h[1-6]|ul|ol|table)>/gi, "\n")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1)")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
      if (e[0] === "#") return String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENTIDADES[e] ?? m;
    })
    .replace(/ /g, " ")
    .replace(/[ \t]+$/gm, "")
    .replace(/^[ \t]+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n\n(- )/g, "\n$1")
    .replace(/\|\n\n(?=[^\n]*\|)/g, "|\n")
    .trim()
    .replace(/(?:^[^\n]*\| *$\n?)+/gm, (b) => `\n${tablaMarkdown(b)}\n\n`)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Texto corto de una línea (para listas): sin las filas separadoras de las tablas. */
export function extracto(html, max) {
  return htmlATexto(html).split("\n").filter((l) => !/^\|[\s:|-]+\|$/.test(l)).join(" ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** "a | b |" (una fila por línea) → tabla Markdown con encabezado, para que el chat y los widgets la dibujen. */
function tablaMarkdown(bloque) {
  const filas = bloque.replace(/\n$/, "").split("\n").map((l) => l.replace(/\| *$/, "").split("|").map((c) => c.trim())).filter((f) => f.some(Boolean));
  if (!filas.length) return "";
  const n = Math.max(...filas.map((f) => f.length));
  const linea = (f) => `| ${Array.from({ length: n }, (_, i) => f[i] ?? "").join(" | ")} |`;
  return [linea(filas[0]), linea(Array(n).fill("---")), ...filas.slice(1).map(linea)].join("\n");
}

/** Texto de un .docx o .pptx (ambos son ZIP con XML). Devuelve null si no es ninguno. */
export function textoOffice(datos, nombre = "") {
  let zip;
  try {
    zip = unzipSync(new Uint8Array(datos));
  } catch {
    return null;
  }
  // Solo el contenido de las etiquetas de texto (w:t, a:t y m:t de ecuaciones); el resto del XML
  // (posiciones de dibujos, estilos…) se ignora. Un párrafo por línea.
  const xmlATexto = (xml, tagTexto, tagParrafo) =>
    xml
      .split(`</${tagParrafo}>`)
      .map((p) =>
        [...p.replace(/<w:tab\/>/g, "<w:t>\t</w:t>").matchAll(new RegExp(`<(?:${tagTexto}|m:t)(?: [^>]*)?>([^<]*)</(?:${tagTexto}|m:t)>`, "g"))]
          .map((m) => m[1])
          .join(""),
      )
      .join("\n")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  const leer = (ruta) => strFromU8(zip[ruta]);

  if (zip["word/document.xml"]) return { tipo: "docx", texto: xmlATexto(leer("word/document.xml"), "w:t", "w:p") };

  const diapositivas = Object.keys(zip)
    .map((r) => r.match(/^ppt\/slides\/slide(\d+)\.xml$/))
    .filter(Boolean)
    .sort((a, b) => a[1] - b[1]);
  if (diapositivas.length) {
    const texto = diapositivas
      .map(([ruta, n]) => {
        const notas = zip[`ppt/notesSlides/notesSlide${n}.xml`] ? xmlATexto(leer(`ppt/notesSlides/notesSlide${n}.xml`), "a:t", "a:p") : "";
        return `--- Diapositiva ${n} ---\n${xmlATexto(leer(ruta), "a:t", "a:p")}${notas ? `\n[Notas] ${notas}` : ""}`;
      })
      .join("\n\n");
    return { tipo: "pptx", texto };
  }
  if (zip["xl/workbook.xml"]) return { tipo: "xlsx", texto: textoXlsx(zip) };
  return /\.(docx|pptx|xlsx)$/i.test(nombre) ? { tipo: "office", texto: "" } : null;
}

const entidadesXml = (s) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");

/** Excel → Markdown: una tabla por hoja (la primera fila con datos hace de encabezado). */
function textoXlsx(zip, maxFilas = 500) {
  const leer = (r) => (zip[r] ? strFromU8(zip[r]) : "");
  const compartidas = [...leer("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    entidadesXml([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("")),
  );
  const nombres = [...leer("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => entidadesXml(m[1]));
  const hojas = Object.keys(zip)
    .map((r) => r.match(/^xl\/worksheets\/sheet(\d+)\.xml$/))
    .filter(Boolean)
    .sort((a, b) => a[1] - b[1]);
  const col = (ref) => [...ref.replace(/\d+/g, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const celda = (v) => String(v ?? "").replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|").trim();
  return hojas
    .map(([ruta, n], i) => {
      const xml = leer(ruta);
      const todas = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)];
      const filas = todas.slice(0, maxFilas).map((fila) => {
        const celdas = [];
        for (const c of fila[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ref = c[1].match(/r="([A-Z]+\d+)"/)?.[1];
          const tipo = c[1].match(/t="([^"]+)"/)?.[1];
          const v = c[2]?.match(/<v>([^<]*)<\/v>/)?.[1];
          const inline = c[2]?.match(/<t[^>]*>([^<]*)<\/t>/)?.[1];
          const valor = tipo === "s" ? compartidas[Number(v)] ?? "" : tipo === "inlineStr" ? entidadesXml(inline ?? "") : entidadesXml(v ?? "");
          celdas[ref ? col(ref) : celdas.length] = celda(valor);
        }
        return Array.from(celdas, (x) => x ?? "");
      }).filter((f) => f.some((x) => x));
      const titulo = `## Hoja: ${nombres[i] ?? n}`;
      if (!filas.length) return `${titulo}\n\n(vacía)`;
      // Columnas vacías a la izquierda (tablas que empiezan en B o C) no aportan nada.
      const desde = Math.min(...filas.map((f) => f.findIndex((x) => x)));
      const ancho = Math.max(...filas.map((f) => f.length)) - desde;
      const linea = (f) => `| ${Array.from({ length: ancho }, (_, j) => f[desde + j] ?? "").join(" | ")} |`;
      const [cab, ...resto] = filas;
      const extra = todas.length > maxFilas ? `\n\n[Solo las primeras ${maxFilas} filas de ${todas.length}]` : "";
      return [titulo, "", linea(cab), `|${" --- |".repeat(ancho)}`, ...resto.map(linea)].join("\n") + extra;
    })
    .join("\n\n");
}

export function normalizar(s = "") {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
