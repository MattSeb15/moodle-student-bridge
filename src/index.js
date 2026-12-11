#!/usr/bin/env node
// moodle-student-bridge: servidor MCP para estudiantes. Cada usuario lo configura con su
// MOODLE_URL y su propio MOODLE_TOKEN (el de la app móvil), sin token de administrador.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { Moodle, MoodleError, cargarEnv, esProfesor, extracto, fecha, faltan, hace, htmlATexto, nombreRol, normalizar } from "./moodle.js";
import { contenidoArchivo, paginasPorLectura, tipoArchivo } from "./archivos.js";
import { datosEvento, formatearEvento, resumen } from "./resumen.js";
import { analizarTarea, describirEntrega, registrarEscritura } from "./escritura.js";
import { FUNCIONES_ESCRITURA, FUNCIONES_LECTURA, limpiarSecretos } from "./seguridad.js";
import { registrarEstudio } from "./estudio.js";
import { registrarOrganizacion } from "./organizacion.js";
import { registrarAsistencia } from "./asistencia.js";
import { Sitios, leerSitios } from "./sitios.js";
import { Anonimizador } from "./privacidad.js";
import { registrarPrompts } from "./prompts.js";
import { enlaces } from "./enlaces.js";
import { AVISO, registrarRestringido, restringidoActivo } from "./restringido.js";
import { claveToken, crearPersistencia } from "./credenciales.js";
import { createHash } from "node:crypto";
import { faltantes, funcionesDelSitio, noSoportadas, ocultarActivo } from "./compatibilidad.js";
import { arbolNotas, enlaceNavegador, metaUi, registrarWidgets, sanear, vistaPrevia } from "./widgets.js";
import { anotacionesDe } from "./anotaciones.js";

cargarEnv();

const MAX_TEXTO = 60_000;

const activado = (v) => ["1", "true"].includes(process.env[v] ?? "");

// Modo remoto (HTTP, para claude.ai web y móvil): ver remoto.js.
const MODO_REMOTO = process.argv.includes("--http") || activado("MOODLE_REMOTO");
// En remoto, escribir en Moodle exige además MOODLE_REMOTO_ESCRITURA=1 (doble llave a propósito).
const MODO_ESCRITURA = activado("MOODLE_ESCRITURA") && (!MODO_REMOTO || activado("MOODLE_REMOTO_ESCRITURA"));

// Uno o varios sitios Moodle (ver sitios.js); las herramientas siempre usan el sitio activo.
// Modo restringido (cuestionarios): triple llave y solo en local. Ver restringido.js.
const MODO_RESTRINGIDO = restringidoActivo(process.env, { remoto: MODO_REMOTO });
if (MODO_RESTRINGIDO) console.error(`\n${AVISO}\n`);
else if (process.env.MOODLE_MODO_RESTRINGIDO === "1")
  console.error(
    MODO_REMOTO
      ? "Modo restringido NO activado en remoto: requiere MOODLE_ESCRITURA=1, MOODLE_REMOTO_ESCRITURA=1, MOODLE_ACEPTO_RESPONSABILIDAD=si y MOODLE_REMOTO_RESTRINGIDO=1."
      : "Modo restringido NO activado: requiere también MOODLE_ESCRITURA=1 y MOODLE_ACEPTO_RESPONSABILIDAD=si (lee los riesgos en docs/MODO_RESTRINGIDO.md).",
  );

const sitios = new Sitios(leerSitios(), { escritura: MODO_ESCRITURA, restringido: MODO_RESTRINGIDO, inicial: process.env.MOODLE_SITIO });
const moodle = () => sitios.actual();

// Tokens renovados desde la página "Conectar Moodle" (modo remoto): dónde se guardan (Render, archivo o memoria).
const persistencia = crearPersistencia();
if (persistencia.tipo === "archivo") {
  const guardados = await persistencia.cargar();
  for (const s of sitios.lista) if (guardados[claveToken(s.sufijo)]) sitios.cambiarToken(s.nombre, guardados[claveToken(s.sufijo)]);
}

/** Explicación práctica para los errores más comunes de conexión. */
export function ayudaError(e) {
  const c = e?.codigo ?? "";
  // Función que este Moodle no tiene o no habilitó para la app móvil: no es culpa del token.
  const disponibles = funcionesDelSitio(sitios.activo ? moodle()._sitio : null);
  if (e?.funcion && disponibles && !disponibles.has(e.funcion) && ["accessexception", "invalidrecord", "servicenotavailable"].includes(c))
    return `Tu Moodle no tiene habilitada la función ${e.funcion} para la app móvil, así que esta parte no está disponible en tu aula (no es un problema de tu token). Usa estado_conexion para ver qué funciona.`;
  if (c === "invalidrecord" && /external_functions/i.test(e?.message ?? ""))
    return "Esta función no existe en la versión de Moodle de tu universidad. Usa estado_conexion para ver qué funciona en tu aula.";
  if (["nopermissions", "requireloginerror", "required_capability_exception", "nopermissiontoviewpage"].includes(c))
    return "Moodle no te deja ver esto: lo restringió el profesor o la universidad (no es un fallo del MCP).";
  if (c === "notingroup" || c === "groupnotfound") return "No perteneces a ese grupo o el curso no usa grupos.";
  if (["invalidtoken", "invalidtokenexception"].includes(c))
    return MODO_REMOTO
      ? "El token de Moodle no es válido o caducó. Usa la herramienta conectar_moodle: te da un enlace para renovarlo en un minuto."
      : "El token no es válido o caducó. Genera uno nuevo con `npx moodle-student-bridge-token` y actualiza MOODLE_TOKEN.";
  if (c === "accessexception")
    return "Moodle rechazó el acceso: el token puede haber caducado o el servicio móvil ya no está habilitado para tu cuenta. Prueba `estado_conexion` y, si sigue, genera un token nuevo.";
  if (/enablewsdescription|webservicesnotenabled|servicenotavailable/i.test(c + e?.message))
    return "Tu Moodle tiene desactivados los servicios web o la app móvil. Sin eso este MCP no puede funcionar; solo el administrador puede activarlos.";
  if (/sitemaintenance/i.test(c + e?.message)) return "Moodle está en mantenimiento. Inténtalo más tarde.";
  if (c === "http" || /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(e?.message ?? ""))
    return "No se pudo conectar con Moodle. Revisa tu conexión a internet y que MOODLE_URL sea correcta.";
  return null;
}

/** Quita el token de cualquier texto que se devuelva al cliente. */
const limpiar = (t) => limpiarSecretos(t, sitios.tokens());

// Modo anónimo: los compañeros aparecen como alias (ver privacidad.js).
const MODO_ANONIMO = ["1", "true"].includes(process.env.MOODLE_ANONIMO ?? "");
const anonimo = new Anonimizador({
  activo: MODO_ANONIMO,
  semilla: process.env.MOODLE_ANONIMO_SEMILLA || createHash("sha256").update(`msb:${sitios.tokens().join(",")}`).digest("hex"),
});
sitios.alCambiar.push(() => (anonimo.listoHasta = 0));

const INFO_SERVIDOR = { name: "moodle-student-bridge", version: "1.12.0" };
const OPCIONES_SERVIDOR = {
    instructions:
      "Herramientas para el Moodle del estudiante. Las de lectura se pueden usar libremente. " +
      "Si existen herramientas preparar_* (modo escritura activado): NUNCA llames a `confirmar` por iniciativa propia. " +
      "Muestra al usuario el resumen completo de preparar_* (avisos y bloqueos incluidos) y llama a `confirmar` solo " +
      "después de que el usuario apruebe explícitamente esa acción concreta. Si la tarea pide declaración de entrega, " +
      "muéstrasela y pide que la acepte antes de usar aceptar_declaracion=true." +
      (MODO_ANONIMO
        ? " Modo anónimo activo: los compañeros aparecen como alias 'Estudiante-XXXX'. No intentes deducir sus nombres reales; usa el alias (también sirve como destinatario de mensajes)."
        : "") +
      (MODO_REMOTO ? " Servidor remoto: no tiene acceso a los archivos del dispositivo del usuario." : "") +
      (MODO_RESTRINGIDO
        ? " MODO RESTRINGIDO activo (herramientas restringido_*, solo para desarrollo y demostración): los intentos van en MODO CIEGO, tú no recibes las preguntas. NUNCA pidas al usuario que te las copie; si las pega o las describe durante un intento, no sugieras, elijas, razones ni expliques respuestas ni des pistas. Marca solo la letra o el texto que el usuario indique literalmente. Antes de iniciar un intento muéstrale los riesgos completos y no pases acepto_riesgos=true sin su aceptación expresa. Si te pide resolverlo, niégate y recuérdale el reglamento académico."
        : ""),
};

const texto = (t) => ({ content: [{ type: "text", text: t }] });

/**
 * Herramientas registradas. Se guardan en una lista para poder crear un servidor MCP por sesión
 * (modo remoto) o uno solo (modo local por stdio).
 */
const HERRAMIENTAS = [];

/** Servidores vivos: al cambiar de sitio se vuelve a ajustar qué herramientas se ven. */
const AJUSTES = new Set();

/**
 * Oculta las herramientas que el Moodle activo no admite (y vuelve a mostrar las que sí). No bloquea:
 * si Moodle no responde, se ven todas y los errores se explican al usarlas.
 */
async function ajustarHerramientas(registradas) {
  if (!ocultarActivo()) return;
  let disponibles;
  try {
    disponibles = funcionesDelSitio(await moodle().sitio());
  } catch {
    return;
  }
  for (const [nombre, h] of registradas) {
    const ocultar = faltantes(nombre, disponibles).length > 0;
    if (ocultar && h.enabled) h.disable();
    else if (!ocultar && !h.enabled) h.enable();
  }
}

/** Crea un servidor MCP con todas las herramientas y comandos rápidos. */
export function crearServidor() {
  const s = new McpServer(INFO_SERVIDOR, OPCIONES_SERVIDOR);
  const registradas = new Map();
  for (const h of HERRAMIENTAS) {
    const config = { title: anotacionesDe(h.nombre).title, description: h.descripcion, inputSchema: h.esquema, annotations: anotacionesDe(h.nombre), ...(h.ui ? { _meta: metaUi(h.ui) } : {}) };
    registradas.set(h.nombre, s.registerTool(h.nombre, config, h.manejar));
  }
  registrarWidgets(s);
  registrarPrompts(s);
  const ajustar = () => ajustarHerramientas(registradas);
  AJUSTES.add(ajustar);
  s.server.onclose = () => AJUSTES.delete(ajustar);
  s.listo = ajustar();
  return s;
}

/**
 * Registra una herramienta y convierte cualquier error en un mensaje legible. La función devuelve texto,
 * un resultado MCP completo, o `{ texto, datos }` cuando hay widget (`opciones.ui`): el texto sigue siendo
 * la respuesta para el asistente y para los clientes sin widgets; `datos` va como structuredContent.
 */
function herramienta(nombre, descripcion, esquema, fn, opciones = {}) {
  const ui = opciones.ui ?? (nombre.startsWith("preparar_") ? "previa" : undefined);
  HERRAMIENTAS.push({ nombre, descripcion, esquema, ui, manejar: async (args) => {
    // Modo anónimo: los alias se cargan ANTES de ejecutar; si falla, no se devuelve nada (falla cerrado).
    if (anonimo.activo) {
      try {
        await anonimo.preparar(moodle());
      } catch (e) {
        return { content: [{ type: "text", text: limpiar(`Error: el modo anónimo no pudo preparar los alias (${e.message}); por privacidad no se muestran resultados.`) }], isError: true };
      }
    }
    let salida;
    try {
      const r = await fn(args ?? {});
      if (typeof r === "string" && ui === "previa") salida = { ...texto(r), structuredContent: vistaPrevia(r) };
      else if (typeof r === "string") salida = texto(r);
      else if (r && typeof r.texto === "string") salida = { ...texto(r.texto), ...(r.datos ? { structuredContent: r.datos } : {}) };
      else salida = r;
    } catch (e) {
      const ayuda = ayudaError(e);
      salida = { content: [{ type: "text", text: `Error: ${e.message}${ayuda ? `\n${ayuda}` : ""}` }], isError: true };
    }
    // Última barrera: ningún texto sale con el token dentro (ni con nombres de compañeros en modo anónimo).
    for (const c of salida.content ?? []) if (c.type === "text") c.text = anonimo.aplicar(limpiar(c.text));
    if (salida.structuredContent) salida.structuredContent = sanear(salida.structuredContent, (t) => anonimo.aplicar(limpiar(t)));
    return salida;
  } });
}

/** Busca un curso por id o por parte del nombre. */
async function resolverCurso(curso) {
  const cursos = await moodle().cursos();
  if (curso === undefined || curso === "") return null;
  const id = Number(curso);
  if (Number.isInteger(id) && cursos.some((c) => c.id === id)) return cursos.find((c) => c.id === id);
  const q = normalizar(String(curso));
  const hallados = cursos.filter((c) => normalizar(`${c.fullname} ${c.shortname}`).includes(q));
  if (hallados.length === 1) return hallados[0];
  if (!hallados.length) throw new MoodleError(`No encontré un curso que coincida con "${curso}". Usa listar_cursos.`);
  throw new MoodleError(
    `"${curso}" coincide con varios cursos:\n${hallados.map((c) => `- [${c.id}] ${c.fullname}`).join("\n")}\nUsa el id.`,
  );
}

/** Busca una tarea por id (de la tarea o del módulo cmid) o por parte del nombre. */
async function resolverTarea(tarea, curso) {
  const c = await resolverCurso(curso);
  const tareas = await moodle().tareas(c ? [c.id] : undefined);
  const id = Number(tarea);
  if (Number.isInteger(id)) {
    const t = tareas.find((t) => t.id === id || t.cmid === id);
    if (t) return t;
  }
  const q = normalizar(String(tarea));
  const hallados = tareas.filter((t) => normalizar(t.name).includes(q));
  if (hallados.length === 1) return hallados[0];
  if (!hallados.length) throw new MoodleError(`No encontré una tarea que coincida con "${tarea}". Usa listar_tareas.`);
  throw new MoodleError(
    `"${tarea}" coincide con varias tareas:\n${hallados.map((t) => `- [${t.id}] ${t.name} (${t.curso})`).join("\n")}\nUsa el id.`,
  );
}

const listaArchivos = (archivos = []) =>
  archivos.map((f) => `- ${f.filename} (${f.mimetype ?? "?"}) → ${f.fileurl}`).join("\n");

// ---------------------------------------------------------------- herramientas

herramienta("quien_soy", "Muestra el usuario y el sitio Moodle conectados (sirve para comprobar el token).", {}, async () => {
  const s = await moodle().sitio();
  return `Usuario: ${s.fullname} (${s.username}, id ${s.userid})\nSitio: ${s.sitename}\nURL: ${s.siteurl}\nVersión Moodle: ${s.release}`;
});

herramienta(
  "listar_cursos",
  "Lista los cursos en los que está matriculado el usuario.",
  {},
  async () => {
    const m = moodle();
    const cursos = await m.cursos();
    const texto = cursos
      .map((c) => `- [${c.id}] ${c.fullname}${c.progress != null ? ` · progreso ${Math.round(c.progress)}%` : ""}`)
      .join("\n");
    const datos = {
      cursos: cursos.map((c) => ({
        id: c.id,
        nombre: c.fullname,
        corto: c.shortname ?? "",
        progreso: c.progress != null ? Math.round(c.progress) : null,
        ultimoAcceso: c.lastaccess || null,
        url: `${m.url}/course/view.php?id=${c.id}`,
      })),
    };
    return { texto: texto || "No estás matriculado en ningún curso.", datos };
  },
  { ui: "cursos" },
);

herramienta(
  "proximos_vencimientos",
  "Línea de tiempo: actividades con fecha de entrega próxima o vencida (tareas, cuestionarios, foros…). Úsala para recordatorios.",
  {
    dias: z.number().int().min(1).max(180).default(14).describe("Cuántos días hacia adelante mirar"),
    incluir_vencidas: z.boolean().default(true).describe("Incluir actividades vencidas de los últimos 7 días"),
  },
  async ({ dias = 14, incluir_vencidas = true }) => {
    const eventos = await moodle().vencimientos({ adelante: dias * 86400, atras: incluir_vencidas ? 7 * 86400 : 0 });
    const datos = { dias, eventos: eventos.map(datosEvento) };
    if (!eventos.length) return { texto: `No hay actividades con vencimiento en los próximos ${dias} días.`, datos };
    return { texto: eventos.map(formatearEvento).join("\n"), datos };
  },
  { ui: "vencimientos" },
);

herramienta(
  "resumen_semanal",
  "Resumen de todo lo importante en una sola llamada: entregas próximas y vencidas, cuestionarios abiertos, anuncios recientes de profesores y notificaciones sin leer. Úsala para '¿qué tengo pendiente?' o '¿qué hay de nuevo?'.",
  { dias: z.number().int().min(1).max(60).default(7).describe("Días hacia adelante para entregas") },
  async ({ dias = 7 }) => resumen(moodle(), { dias, conDatos: true }),
  { ui: "inicio" },
);

herramienta(
  "notificaciones",
  "Notificaciones de la campana de Moodle: calificaciones publicadas, retroalimentación, mensajes de foros, cambios en tareas, etc. No las marca como leídas.",
  {
    solo_no_leidas: z.boolean().default(false).describe("Mostrar solo las no leídas"),
    limite: z.number().int().min(1).max(100).default(20),
  },
  async ({ solo_no_leidas = false, limite = 20 }) => {
    const r = await moodle().notificaciones(solo_no_leidas ? 100 : limite);
    const lista = r.notifications.filter((n) => !solo_no_leidas || !n.read).slice(0, limite);
    const datos = {
      sinLeer: r.unreadcount,
      lista: lista.map((n) => ({
        asunto: n.subject,
        fecha: n.timecreated,
        leida: !!n.read,
        url: n.contexturl || null,
        extracto: n.smallmessage && n.smallmessage !== n.subject ? extracto(n.smallmessage, 300) : null,
      })),
      url: `${moodle().url}/message/output/popup/notifications.php`,
    };
    if (!lista.length) return { texto: "No hay notificaciones.", datos };
    const texto = [
      `Sin leer: ${r.unreadcount}`,
      ...lista.map(
        (n) =>
          `- ${n.read ? "" : "● "}${n.subject}\n  ${fecha(n.timecreated)}${n.contexturl ? ` · ${n.contexturl}` : ""}${
            n.smallmessage && n.smallmessage !== n.subject ? `\n  ${extracto(n.smallmessage, 300)}` : ""
          }`,
      ),
    ].join("\n");
    return { texto, datos };
  },
  { ui: "notificaciones" },
);

herramienta(
  "mensajes",
  "Conversaciones de la mensajería de Moodle (mensajes de profesores o compañeros) con su último mensaje.",
  { limite: z.number().int().min(1).max(50).default(10) },
  async ({ limite = 10 }) => {
    const { userid } = await moodle().sitio();
    const convs = await moodle().conversaciones(limite);
    const datos = {
      url: `${moodle().url}/message/index.php`,
      conversaciones: convs.map((c) => {
        const ult = c.messages?.[0];
        return {
          id: c.id,
          nombre: c.name || c.members.filter((m) => m.id !== userid).map((m) => m.fullname).join(", ") || "(sin nombre)",
          sinLeer: c.unreadcount || 0,
          ultimo: ult ? { texto: htmlATexto(ult.text).slice(0, 200), fecha: ult.timecreated, tuyo: ult.useridfrom === userid } : null,
          url: `${moodle().url}/message/index.php?convid=${c.id}`,
        };
      }),
    };
    if (!convs.length) return { texto: "No tienes conversaciones.", datos };
    const texto = convs
      .map((c) => {
        const otros = c.members.filter((m) => m.id !== userid).map((m) => m.fullname).join(", ");
        const ult = c.messages?.[0];
        return `- [${c.id}] ${c.name || otros || "(sin nombre)"}${c.unreadcount ? ` · ${c.unreadcount} sin leer` : ""}${
          ult ? `\n  Último (${fecha(ult.timecreated)}): ${htmlATexto(ult.text).slice(0, 300)}` : ""
        }`;
      })
      .join("\n");
    return { texto, datos };
  },
  { ui: "mensajes" },
);

herramienta(
  "anuncios",
  "Anuncios de profesores y discusiones de foros recientes. Por defecto solo los foros de Avisos/Anuncios.",
  {
    curso: z.string().optional().describe("Id o parte del nombre del curso (opcional)"),
    dias: z.number().int().min(1).max(365).default(30).describe("Antigüedad máxima en días"),
    incluir_foros_generales: z.boolean().default(false).describe("Incluir también los foros de discusión normales"),
  },
  async ({ curso, dias = 30, incluir_foros_generales = false }) => {
    const c = await resolverCurso(curso);
    const foros = (await moodle().foros(c ? [c.id] : undefined)).filter((f) => incluir_foros_generales || f.type === "news");
    const ds = await moodle().discusiones(foros, { desde: Math.floor(Date.now() / 1000) - dias * 86400 });
    const datos = {
      dias,
      discusiones: ds.map((d) => ({
        id: d.discussion,
        titulo: d.name,
        curso: d.curso,
        foro: d.foro,
        autor: d.userfullname ?? null,
        fecha: d.created,
        respuestas: d.numreplies || 0,
        extracto: extracto(d.message, 400),
        texto: htmlATexto(d.message).slice(0, 4000),
        url: `${moodle().url}/mod/forum/discuss.php?d=${d.discussion}`,
      })),
    };
    if (!ds.length) return { texto: `No hay anuncios en los últimos ${dias} días.`, datos };
    const texto = ds
      .map(
        (d) =>
          `- [discusión ${d.discussion}] ${d.name}\n  ${d.curso} · ${d.foro} · ${d.userfullname ?? "?"} · ${fecha(d.created)}${
            d.numreplies ? ` · ${d.numreplies} respuestas` : ""
          }\n  ${extracto(d.message, 400)}`,
      )
      .join("\n");
    return { texto, datos };
  },
  { ui: "anuncios" },
);

herramienta(
  "ver_discusion",
  "Muestra una discusión de foro completa (anuncio y respuestas) con sus adjuntos.",
  { discusion: z.number().int().describe("Id de la discusión (aparece en anuncios)") },
  async ({ discusion }) => {
    const r = await moodle().llamar("mod_forum_get_discussion_posts", { discussionid: discusion, sortby: "created", sortdirection: "ASC" });
    const nivel = new Map();
    const datos = {
      titulo: r.posts[0]?.subject ?? "Discusión",
      url: `${moodle().url}/mod/forum/discuss.php?d=${discusion}`,
      posts: r.posts.map((p) => {
        const n = p.parentid && nivel.has(p.parentid) ? Math.min(nivel.get(p.parentid) + 1, 4) : 0;
        nivel.set(p.id, n);
        return {
          asunto: p.subject,
          autor: p.author?.fullname ?? "?",
          fecha: p.timecreated,
          texto: htmlATexto(p.message).slice(0, 6000),
          nivel: n,
          adjuntos: (p.attachments ?? []).map((a) => ({ nombre: a.filename, url: enlaceNavegador(a.url ?? a.fileurl) })),
        };
      }),
    };
    const texto = r.posts
      .map((p) => {
        const adj = (p.attachments ?? []).map((a) => `  · ${a.filename} → ${a.url ?? a.fileurl}`).join("\n");
        return `## ${p.subject}\n${p.author?.fullname ?? "?"} · ${fecha(p.timecreated)}\n${htmlATexto(p.message)}${adj ? `\nAdjuntos:\n${adj}` : ""}`;
      })
      .join("\n\n");
    return { texto, datos };
  },
  { ui: "discusion" },
);

herramienta(
  "cuestionarios",
  "Cuestionarios/exámenes en línea: cuándo abren y cierran, tiempo límite, intentos usados y mejor nota.",
  {
    curso: z.string().optional().describe("Id o parte del nombre del curso (opcional)"),
    solo_disponibles: z.boolean().default(false).describe("Solo los que están abiertos o abrirán pronto"),
  },
  async ({ curso, solo_disponibles = false }) => {
    const c = await resolverCurso(curso);
    const ahora = Date.now() / 1000;
    let qs = await moodle().cuestionarios(c ? [c.id] : undefined);
    if (solo_disponibles) qs = qs.filter((q) => !q.timeclose || q.timeclose > ahora);
    if (!qs.length) return "No hay cuestionarios.";
    qs.sort((a, b) => (a.timeclose || Infinity) - (b.timeclose || Infinity));
    const estados = await Promise.all(qs.map((q) => moodle().estadoCuestionario(q.id)));
    return qs
      .map((q, i) => {
        const { intentos, mejor } = estados[i];
        const usados = intentos ? intentos.filter((a) => a.state !== "abandoned").length : "?";
        const enCurso = intentos?.some((a) => a.state === "inprogress") ? " · ⚠ tienes un intento sin terminar" : "";
        const nota = mejor?.hasgrade ? ` · mejor nota: ${+mejor.grade.toFixed(2)}/${q.grade}` : "";
        const estado = q.timeopen && q.timeopen > ahora ? "aún no abre" : q.timeclose && q.timeclose < ahora ? "cerrado" : "abierto";
        return `- [${q.id}] ${q.name} — ${q.curso}\n  Estado: ${estado} · Abre: ${fecha(q.timeopen)} · Cierra: ${fecha(q.timeclose)}${
          q.timeclose && q.timeclose > ahora ? ` (${faltan(q.timeclose)})` : ""
        }\n  Tiempo límite: ${q.timelimit ? `${Math.round(q.timelimit / 60)} min` : "sin límite"} · Intentos: ${usados}/${q.attempts || "∞"}${nota}${enCurso}\n  ${moodle().url}/mod/quiz/view.php?id=${q.coursemodule}`;
      })
      .join("\n");
  },
);

herramienta(
  "listar_tareas",
  "Lista las tareas (mod_assign) del usuario con sus fechas y el enlace para entregarlas en Moodle. Se puede filtrar por curso.",
  {
    curso: z.string().optional().describe("Id o parte del nombre del curso (opcional)"),
    solo_futuras: z.boolean().default(false).describe("Solo tareas cuya fecha de entrega aún no pasó"),
  },
  async ({ curso, solo_futuras = false }) => {
    const c = await resolverCurso(curso);
    const ahora = Date.now() / 1000;
    const tareas = (await moodle().tareas(c ? [c.id] : undefined))
      .filter((t) => !solo_futuras || !t.duedate || t.duedate > ahora)
      .sort((a, b) => (a.duedate || Infinity) - (b.duedate || Infinity));
    if (!tareas.length) return "No hay tareas.";
    return tareas
      .map((t) => `- [${t.id}] ${t.name} — ${t.cursoCorto}\n  Vence: ${fecha(t.duedate)}${t.duedate ? ` (${faltan(t.duedate)})` : ""}\n  📤 Entregar en Moodle: ${moodle().enlaceEntrega(t.cmid)}`)
      .join("\n");
  },
);

herramienta(
  "ver_tarea",
  "Muestra una tarea completa: enunciado, fechas, archivos adjuntos, estado de mi entrega, retroalimentación y el enlace para entregarla. Para subir un archivo, dale al usuario el enlace 📤: abre la tarea en Moodle lista para subir.",
  {
    tarea: z.string().describe("Id de la tarea (o id de módulo de la URL view.php?id=) o parte de su nombre"),
    curso: z.string().optional().describe("Id o nombre del curso para desambiguar (opcional)"),
  },
  async ({ tarea, curso }) => {
    const t = await resolverTarea(tarea, curso);
    const url = moodle().url;
    const archivo = (f) => ({ nombre: f.filename, url: enlaceNavegador(f.fileurl), fecha: f.timemodified || null });
    const datos = {
      nombre: t.name,
      curso: t.curso,
      url: `${url}/mod/assign/view.php?id=${t.cmid}`,
      apertura: t.allowsubmissionsfromdate || null,
      vence: t.duedate || null,
      corte: t.cutoffdate || null,
      notaMaxima: t.grade > 0 ? t.grade : null,
      enunciado: limpiar(htmlATexto(t.intro) || "").slice(0, 8000) || null,
      adjuntos: (t.introattachments ?? []).map(archivo),
      entrega: null,
      retro: null,
      entregar: null,
    };
    const partes = [
      `# ${t.name}`,
      `Curso: ${t.curso}`,
      `Id tarea: ${t.id} · Id módulo: ${t.cmid}`,
      `URL: ${url}/mod/assign/view.php?id=${t.cmid}`,
      t.allowsubmissionsfromdate ? `Apertura: ${fecha(t.allowsubmissionsfromdate)}` : null,
      `Vence: ${fecha(t.duedate)}${t.duedate ? ` (${faltan(t.duedate)})` : ""}`,
      t.cutoffdate ? `Fecha límite (corte): ${fecha(t.cutoffdate)}` : null,
      t.grade > 0 ? `Calificación máxima: ${t.grade}` : null,
      "",
      "## Enunciado",
      htmlATexto(t.intro) || "(sin descripción)",
    ];
    if (t.introattachments?.length) partes.push("", "## Archivos adjuntos (usa leer_archivo)", listaArchivos(t.introattachments));

    try {
      const a = await analizarTarea(moodle(), t);
      const { s, sub: ent } = a;
      partes.push("", "## Mi entrega", describirEntrega(a));
      if (!a.bloqueos.length && (a.archivosOn || a.textoOn)) {
        datos.entregar = moodle().enlaceEntrega(t.cmid);
        partes.push(`📤 Entregar o editar en Moodle (sube ahí tu archivo): ${datos.entregar}`);
      }
      if (s.lastattempt?.gradingstatus) partes.push(`Calificación: ${s.lastattempt.gradingstatus === "graded" ? "calificada" : "sin calificar"}`);
      if (ent?.timemodified && ent.status !== "new") partes.push(`Última modificación: ${fecha(ent.timemodified)}`);
      datos.entrega = {
        estado: a.estado,
        clave: ent?.status ?? "new",
        disponibilidad: a.disponibilidad,
        calificada: s.lastattempt?.gradingstatus ? s.lastattempt.gradingstatus === "graded" : null,
        modificada: ent?.timemodified && ent.status !== "new" ? ent.timemodified : null,
        grupal: !!a.grupal,
        archivos: [],
        texto: null,
        avisos: a.avisos,
      };
      for (const p of ent?.plugins ?? []) {
        for (const area of p.fileareas ?? []) if (area.files?.length) {
          partes.push("Archivos enviados:", listaArchivos(area.files));
          datos.entrega.archivos.push(...area.files.map(archivo));
        }
        for (const ed of p.editorfields ?? []) if (ed.text) {
          partes.push(`Texto enviado:\n${htmlATexto(ed.text)}`);
          datos.entrega.texto = htmlATexto(ed.text).slice(0, 8000);
        }
      }
      if (s.feedback) {
        partes.push("", "## Retroalimentación", `Nota: ${s.feedback.gradefordisplay ? htmlATexto(s.feedback.gradefordisplay) : "—"}`);
        datos.retro = {
          nota: s.feedback.gradefordisplay ? htmlATexto(s.feedback.gradefordisplay) : null,
          fecha: s.feedback.gradeddate || null,
          comentarios: [],
          archivos: [],
        };
        for (const p of s.feedback.plugins ?? []) {
          for (const ed of p.editorfields ?? []) if (ed.text) {
            partes.push(htmlATexto(ed.text));
            datos.retro.comentarios.push(htmlATexto(ed.text).slice(0, 8000));
          }
          for (const area of p.fileareas ?? []) if (area.files?.length) {
            partes.push(listaArchivos(area.files));
            datos.retro.archivos.push(...area.files.map(archivo));
          }
        }
      }
    } catch (e) {
      partes.push("", `(No se pudo leer el estado de la entrega: ${e.message})`);
    }
    return { texto: partes.filter((p) => p !== null).join("\n"), datos };
  },
  { ui: "tarea" },
);

herramienta(
  "ver_curso",
  "Muestra el contenido de un curso: secciones, actividades, recursos y archivos.",
  {
    curso: z.string().describe("Id o parte del nombre del curso"),
    seccion: z.string().optional().describe("Filtrar por parte del nombre de la sección (opcional)"),
  },
  async ({ curso, seccion }) => {
    const c = await resolverCurso(curso);
    const secciones = await moodle().contenidosCurso(c.id);
    const q = seccion ? normalizar(seccion) : null;
    const salida = [`# ${c.fullname}`];
    const datos = { curso: c.fullname, url: `${moodle().url}/course/view.php?id=${c.id}`, secciones: [] };
    for (const s of secciones) {
      if (q && !normalizar(s.name).includes(q)) continue;
      if (!s.modules.length && !s.summary) continue;
      salida.push("", `## ${s.name}`);
      if (s.summary) salida.push(htmlATexto(s.summary));
      const sec = { nombre: s.name, resumen: s.summary ? htmlATexto(s.summary).slice(0, 600) : null, actividades: [] };
      datos.secciones.push(sec);
      for (const m of s.modules) {
        if (m.uservisible === false) continue;
        const estado = m.completiondata?.state;
        sec.actividades.push({
          tipo: m.modname,
          nombre: m.name,
          url: m.url ?? null,
          descripcion: m.description ? htmlATexto(m.description).slice(0, 2000) : null,
          completada: estado == null ? null : estado === 1 || estado === 2,
          archivos: (m.contents ?? []).filter((f) => f.type === "file").slice(0, 20).map((f) => ({ nombre: f.filename, url: enlaceNavegador(f.fileurl) })),
        });
        salida.push(`- [${m.modname} · id ${m.id}] ${m.name}${m.url ? ` → ${m.url}` : ""}`);
        if (m.description) salida.push(`  ${htmlATexto(m.description).replace(/\n/g, "\n  ")}`);
        for (const f of m.contents ?? []) {
          if (f.type === "file") salida.push(`    · ${f.filename} → ${f.fileurl}`);
          else if (f.type === "url") salida.push(`    · enlace externo → ${f.fileurl}`);
        }
      }
    }
    const txt = salida.join("\n");
    // Los clientes no pintan widgets con resultados muy grandes (~150 000 caracteres): si el curso es enorme,
    // se recortan las descripciones (el enlace a Moodle sigue ahí).
    if (JSON.stringify(datos).length > 100_000)
      for (const sec of datos.secciones) for (const a of sec.actividades) if (a.descripcion?.length > 300) a.descripcion = `${a.descripcion.slice(0, 300)}…`;
    return { texto: txt.length > MAX_TEXTO ? `${txt.slice(0, MAX_TEXTO)}\n\n[Recortado. Filtra por sección para ver el resto.]` : txt, datos };
  },
  { ui: "curso" },
);

herramienta(
  "leer_archivo",
  "Descarga un archivo de Moodle (URL de pluginfile que aparece en ver_tarea, ver_curso o ver_discusion) y devuelve su contenido: PDF (texto por páginas; las páginas escaneadas van como imágenes para que las leas tú), Word en Markdown con tablas, PowerPoint, Excel como tablas, HTML, texto e imágenes. En PDFs largos o escaneados usa `paginas` para pedir solo un rango; no pidas más páginas de las que necesitas.",
  {
    url: z.string().url().describe("fileurl del archivo en Moodle"),
    paginas: z.string().optional().describe('Solo PDFs: rango de páginas, p. ej. "6-10", "7" o "12-" (opcional)'),
  },
  async ({ url, paginas }) => {
    const m = moodle();
    if (new URL(url).origin !== new URL(m.url).origin) throw new MoodleError("La URL no pertenece al sitio Moodle configurado.");
    let ruta, tipo, datos, cab;
    if (MODO_REMOTO) {
      // En remoto no se guarda en el disco del servidor: se lee en memoria y se ofrece un enlace temporal.
      datos = await m.bajar(url);
      ruta = decodeURIComponent(new URL(url).pathname.split("/").pop() || "archivo");
      tipo = tipoArchivo(ruta);
      const nombre = ruta;
      const l = enlaces.descarga(async () => ({ nombre, tipo, datos }), { nombre });
      cab = `Archivo: ${nombre}\n⬇ Descargar el original: ${l.url} (un solo uso, 15 min)\n`;
    } else {
      ({ ruta, tipo, datos } = await m.descargar(url));
      tipo = tipoArchivo(ruta, tipo);
      cab = `Archivo guardado en: ${ruta}\nTipo: ${tipo}\n`;
    }
    const c = await contenidoArchivo({ datos, nombre: ruta, tipo, paginas, porLectura: paginasPorLectura() });
    if (c.soportado === false) return `${cab}No puedo extraer el texto de este formato${MODO_REMOTO ? "; descárgalo con el enlace" : "; ábrelo desde la ruta indicada"}.`;
    if (!c.imagenes.length) return `${cab}${c.texto}`;
    return { content: [{ type: "text", text: `${cab}${c.texto}` }, ...c.imagenes.map((i) => ({ type: "image", data: i.data, mimeType: i.mimeType }))] };
  },
);

herramienta(
  "calificaciones",
  "Muestra mis calificaciones de un curso (libro de calificaciones).",
  { curso: z.string().describe("Id o parte del nombre del curso") },
  async ({ curso }) => {
    const c = await resolverCurso(curso);
    const { userid } = await moodle().sitio();
    const r = await moodle().llamar("gradereport_user_get_grade_items", { courseid: c.id, userid });
    const items = r.usergrades?.[0]?.gradeitems ?? [];
    const datos = { curso: c.fullname, url: `${moodle().url}/grade/report/user/index.php?id=${c.id}`, ...arbolNotas(items, moodle().url) };
    if (!items.length) return { texto: "No hay calificaciones visibles en este curso.", datos };
    const texto = [
      `# Calificaciones · ${c.fullname}`,
      ...items.map((i) => {
        const nombre =
          i.itemtype === "course" ? "TOTAL DEL CURSO" : i.itemname || (i.itemtype === "category" ? "Subtotal de categoría" : "(sin nombre)");
        const fb = i.feedback ? `\n  Comentario: ${htmlATexto(i.feedback).replace(/\n/g, "\n  ")}` : "";
        const rango = htmlATexto(i.rangeformatted ?? "?");
        return `- ${nombre}: ${i.gradeformatted || "—"} (rango ${rango}${i.percentageformatted ? `, ${i.percentageformatted}` : ""})${fb}`;
      }),
    ].join("\n");
    return { texto, datos };
  },
  { ui: "calificaciones" },
);

herramienta(
  "participantes",
  "Lista de participantes de un curso (profesores y compañeros) con rol y último acceso. Se puede filtrar por uno de TUS grupos, por nombre o por rol. Moodle no deja a los estudiantes ver los integrantes de grupos ajenos.",
  {
    curso: z.string().describe("Id o parte del nombre del curso"),
    grupo: z.string().optional().describe("Nombre o id de uno de tus grupos, o 'mio' para tu grupo"),
    buscar: z.string().optional().describe("Parte del nombre de la persona"),
    rol: z.enum(["todos", "estudiantes", "profesores"]).default("todos"),
    incluir_correos: z.boolean().default(false).describe("Mostrar correos (solo si el usuario los pide)"),
  },
  async ({ curso, grupo, buscar, rol = "todos", incluir_correos = false }) => {
    const c = await resolverCurso(curso);
    const m = moodle();
    const { userid } = await m.sitio();
    let g = null;
    if (grupo) {
      const mios = await m.misGrupos(c.id);
      const q = normalizar(grupo);
      g = /^(mio|mío|mi grupo|mis grupos|yo)$/.test(q)
        ? mios[0]
        : mios.find((x) => String(x.id) === grupo || normalizar(x.name) === q) ?? mios.find((x) => normalizar(x.name).includes(q));
      if (!g) {
        const todos = await m.gruposDelCurso(c.id);
        const existe = todos.find((x) => String(x.id) === grupo || normalizar(x.name) === q || normalizar(x.name).includes(q));
        if (existe)
          return `El grupo "${existe.name}" existe, pero no perteneces a él. Moodle no permite a los estudiantes ver los integrantes de grupos ajenos (requiere el permiso "Acceder a todos los grupos").\nTus grupos en este curso: ${mios.map((x) => x.name).join(", ") || "ninguno"}.`;
        return `No encontré el grupo "${grupo}". Tus grupos en este curso: ${mios.map((x) => x.name).join(", ") || "ninguno"}.`;
      }
    }
    let us = await m.participantes(c.id, g?.id);
    if (buscar) us = us.filter((u) => normalizar(u.fullname).includes(normalizar(buscar)));
    if (rol === "profesores") us = us.filter(esProfesor);
    if (rol === "estudiantes") us = us.filter((u) => !esProfesor(u));
    if (!us.length) return "No hay participantes que coincidan.";
    const fila = (u) =>
      `- ${u.fullname}${u.id === userid ? " (tú)" : ""} · ${(u.roles ?? []).map(nombreRol).join(", ") || "sin rol"} · último acceso al curso: ${hace(u.lastcourseaccess)}${
        incluir_correos && u.email ? ` · ${u.email}` : ""
      }`;
    const profes = us.filter(esProfesor).sort((a, b) => a.fullname.localeCompare(b.fullname));
    // En modo anónimo se ordena por alias: el orden alfabético real delataría los nombres.
    const orden = (u) => (anonimo.activo ? anonimo.aplicar(u.fullname) : u.fullname);
    const alumnos = us.filter((u) => !esProfesor(u)).sort((a, b) => orden(a).localeCompare(orden(b)));
    const persona = (u) => ({
      nombre: u.fullname,
      tu: u.id === userid,
      roles: (u.roles ?? []).map(nombreRol),
      grupos: (u.groups ?? []).map((x) => x.name),
      acceso: u.lastcourseaccess || null,
      correo: incluir_correos && u.email ? u.email : null,
    });
    const datos = { curso: c.fullname, grupo: g?.name ?? null, profesores: profes.map(persona), estudiantes: alumnos.map(persona) };
    const texto = [
      `# Participantes · ${c.fullname}${g ? ` · grupo ${g.name}` : ""}`,
      `${us.length} participantes encontrados`,
      ...(profes.length ? ["", `## Profesores (${profes.length})`, ...profes.map(fila)] : []),
      ...(alumnos.length ? ["", `## Estudiantes (${alumnos.length})`, ...alumnos.map(fila)] : []),
    ].join("\n");
    return { texto, datos };
  },
  { ui: "participantes" },
);

herramienta(
  "mis_grupos",
  "Mis grupos en cada curso (o en uno) con sus integrantes, y los nombres de los demás grupos del curso. Útil para saber con quién te tocó un trabajo en grupo.",
  { curso: z.string().optional().describe("Id o parte del nombre del curso (opcional: todos)") },
  async ({ curso }) => {
    const m = moodle();
    const { userid } = await m.sitio();
    const c = await resolverCurso(curso);
    const cursos = c ? [c] : await m.cursos();
    const datos = { cursos: [] };
    const bloques = await Promise.all(
      cursos.map(async (cu) => {
        const [mios, todos] = await Promise.all([m.misGrupos(cu.id), m.gruposDelCurso(cu.id)]);
        if (!mios.length && !todos.length) return c ? `# ${cu.fullname}\nEste curso no usa grupos.` : null;
        const dc = { curso: cu.fullname, grupos: [], otros: [] };
        datos.cursos.push(dc);
        const partes = [`# ${cu.fullname}`];
        if (!mios.length) partes.push("No perteneces a ningún grupo en este curso.");
        for (const g of mios) {
          const miembros = await m.participantes(cu.id, g.id).catch(() => []);
          const nombres = miembros
            .filter((u) => !esProfesor(u))
            .map((u) => (u.id === userid ? `${u.fullname} (tú)` : u.fullname))
            .sort((x, y) => anonimo.aplicar(x).localeCompare(anonimo.aplicar(y)));
          const titulo = /^grupo\b/i.test(g.name) ? g.name : `Grupo ${g.name}`;
          dc.grupos.push({
            nombre: titulo,
            integrantes: miembros
              .filter((u) => !esProfesor(u))
              .map((u) => ({ nombre: u.fullname, tu: u.id === userid }))
              .sort((x, y) => anonimo.aplicar(x.nombre).localeCompare(anonimo.aplicar(y.nombre))),
          });
          partes.push(`## ${titulo} (${nombres.length} integrantes)`, ...nombres.map((n) => `- ${n}`));
        }
        const otros = todos.filter((g) => !mios.some((x) => x.id === g.id));
        dc.otros = otros.map((g) => g.name);
        if (otros.length) partes.push(`Otros grupos del curso: ${otros.map((g) => g.name).join(", ")} (Moodle no muestra sus integrantes a estudiantes).`);
        return partes.join("\n");
      }),
    );
    const txt = bloques.filter(Boolean).join("\n\n");
    datos.cursos.sort((a, b) => cursos.findIndex((x) => x.fullname === a.curso) - cursos.findIndex((x) => x.fullname === b.curso));
    return { texto: txt || "No perteneces a ningún grupo en tus cursos.", datos };
  },
  { ui: "grupos" },
);

/** Qué funciones de Moodle necesita cada parte del MCP. */
const FUNCIONALIDADES = [
  ["Cursos y contenido", ["core_enrol_get_users_courses", "core_course_get_contents"]],
  ["Entregas y fechas", ["core_calendar_get_action_events_by_timesort", "mod_assign_get_assignments", "mod_assign_get_submission_status"]],
  ["Cuestionarios", ["mod_quiz_get_quizzes_by_courses", "mod_quiz_get_user_quiz_attempts", "mod_quiz_get_user_best_grade"]],
  ["Calificaciones", ["gradereport_user_get_grade_items"]],
  ["Revisión de cuestionarios", ["mod_quiz_get_attempt_review", "mod_quiz_get_combined_review_options"]],
  ["Novedades", ["core_course_get_updates_since"]],
  ["Calendario y suscripción", ["core_calendar_get_calendar_events", "core_calendar_get_calendar_export_token"]],
  ["Resumen de notas", ["gradereport_overview_get_course_grades"]],
  ["Conversaciones completas", ["core_message_get_conversation_messages"]],
  ["Asistencia (pantalla móvil)", ["tool_mobile_get_content"]],
  ["Foros y anuncios", ["mod_forum_get_forums_by_courses", "mod_forum_get_forum_discussions", "mod_forum_get_discussion_posts"]],
  ["Notificaciones y mensajes", ["message_popup_get_popup_notifications", "core_message_get_conversations"]],
  ["Participantes y grupos", ["core_enrol_get_enrolled_users", "core_group_get_course_user_groups", "core_group_get_groups_for_selector"]],
  ["Escritura: entregas", ["mod_assign_save_submission", "mod_assign_submit_for_grading", "mod_assign_remove_submission", "core_files_get_unused_draft_itemid"]],
  ["Escritura: mensajes", ["core_message_send_messages_to_conversation", "core_message_send_instant_messages"]],
  ["Escritura: foros", ["mod_forum_add_discussion_post", "mod_forum_add_discussion", "mod_forum_update_discussion_post", "mod_forum_delete_post"]],
  ["Modo restringido: cuestionarios", ["mod_quiz_start_attempt", "mod_quiz_get_attempt_data", "mod_quiz_save_attempt", "mod_quiz_process_attempt", "mod_quiz_get_attempt_summary"]],
];

herramienta(
  "estado_conexion",
  "Diagnóstico: comprueba que el token funciona, la versión de Moodle, el modo activo (lectura/escritura) y qué funciones del MCP admite este Moodle. Úsala si algo falla.",
  {},
  async () => {
    const m = moodle();
    let s;
    try {
      s = await m.llamar("core_webservice_get_site_info");
    } catch (e) {
      return `❌ No se pudo conectar con ${m.url}.\n${e.message}\n${ayudaError(e) ?? ""}`.trim();
    }
    const disponibles = new Set((s.functions ?? []).map((f) => f.name));
    const filas = FUNCIONALIDADES.map(([nombre, fns]) => {
      const faltan = fns.filter((f) => !disponibles.has(f));
      const esEscritura = nombre.startsWith("Escritura");
      const estado = faltan.length === 0 ? "✅" : faltan.length === fns.length ? "❌" : "⚠";
      const nota = esEscritura && !MODO_ESCRITURA ? " (modo escritura desactivado)" : "";
      return `${estado} ${nombre}${nota}${faltan.length ? ` · faltan: ${faltan.join(", ")}` : ""}`;
    });
    const usadas = [...FUNCIONES_LECTURA, "tool_mobile_get_content", ...(MODO_ESCRITURA ? FUNCIONES_ESCRITURA : [])];
    return [
      "# Estado de la conexión",
      `✅ Token válido · usuario: ${s.fullname}`,
      `Sitio: ${s.sitename} · ${s.siteurl}`,
      `Moodle ${s.release}`,
      `Modo: ${MODO_ESCRITURA ? "lectura + ESCRITURA (con confirmación)" : "solo lectura"}${MODO_RESTRINGIDO ? " + RESTRINGIDO (cuestionarios)" : ""}`,
      ...(MODO_RESTRINGIDO ? ["", AVISO, ""] : []),
      `Subida de archivos: ${s.uploadfiles ? `permitida (máx. ${Math.round((s.usermaxuploadfilesize ?? 0) / 1048576)} MB por archivo)` : "no permitida"}`,
      `Funciones del sitio disponibles para tu token: ${disponibles.size} · el MCP usa ${usadas.filter((f) => disponibles.has(f)).length}/${usadas.length}`,
      "",
      "## Qué funciona en este Moodle",
      ...filas,
      ...(() => {
        const ocultas = noSoportadas(HERRAMIENTAS.map((h) => h.nombre), funcionesDelSitio(s));
        const lista = Object.entries(ocultas).map(([h, fs]) => `- ${h} · falta ${fs.join(", ")}`);
        if (!lista.length) return [];
        return ["", ocultarActivo() ? "## Herramientas ocultas en este Moodle (no funcionarían aquí)" : "## Herramientas que no funcionarán en este Moodle", ...lista];
      })(),
      "",
      "Nota: Moodle no informa cuándo caduca el token; si caduca, las herramientas avisarán con instrucciones para renovarlo.",
    ].join("\n");
  },
);

// Fase 2: estudiar (solo lectura).
registrarEstudio({ herramienta, moodle, resolverCurso, remoto: MODO_REMOTO });
// Fase 3: organización (solo lectura).
registrarOrganizacion({ herramienta, moodle, resolverCurso, remoto: MODO_REMOTO });

herramienta(
  "archivos_privados",
  "Lista tus archivos privados de Moodle (\"Mis archivos privados\"). Puedes subir ahí un archivo desde la app oficial de Moodle y luego entregarlo con preparar_entrega (privados).",
  {},
  async () => {
    const fs = await moodle().archivosPrivados();
    const datos = {
      url: `${moodle().url}/user/files.php`,
      archivos: fs.map((f) => ({ nombre: f.filename, carpeta: f.filepath || "/", tamano: f.filesize ?? 0, fecha: f.timemodified ?? null, url: enlaceNavegador(f.url) })),
    };
    if (!fs.length) return { datos, texto: "No tienes archivos privados. Puedes subirlos desde la app de Moodle (menú → Archivos) o desde la web (Mis archivos privados)." };
    const texto = ["# Mis archivos privados", ...fs.map((f) => `- ${f.ruta} (${Math.ceil((f.filesize ?? 0) / 1024)} KB · ${fecha(f.timemodified)})`), "", "Para entregar uno: preparar_entrega con privados=[\"nombre\"]."].join("\n");
    return { texto, datos };
  },
  { ui: "archivos" },
);

// Renovar el token desde el chat (solo remoto): enlace temporal a la página "Conectar Moodle".
if (MODO_REMOTO)
  herramienta(
    "conectar_moodle",
    "Renueva el acceso a Moodle cuando el token caduca o hay que cambiarlo: devuelve un enlace temporal (15 min, un solo uso) a una página donde el usuario inicia sesión (Microsoft/Google o usuario y contraseña). La contraseña nunca pasa por el chat.",
    {},
    async () => {
      const s = sitios.buscar(sitios.activo);
      const l = enlaces.conectar({ sitio: s.nombre });
      return [
        `🔑 [Conectar Moodle](${l.url}) · un solo uso, válido 15 min`,
        "",
        "Si tu universidad usa Microsoft o Google: la página tiene un botón para iniciar sesión; después hay que copiar un enlace moodlemobile://… y pegarlo (es más fácil desde una computadora).",
        `Al terminar, el token nuevo se usa al instante${persistencia.tipo === "render" ? " y se guarda en Render (redeploy automático)" : persistencia.tipo === "archivo" ? " y se guarda en el servidor" : "; ⚠ este servidor solo lo guarda en memoria (configura RENDER_API_KEY o MOODLE_DATOS)"}.`,
        "Muéstrale el enlace al usuario tal cual: es privado.",
      ].join("\n");
    },
  );

// Herramientas que modifican Moodle: solo si el usuario las activa explícitamente.
const confirmaciones = MODO_ESCRITURA ? registrarEscritura({ herramienta, moodle, resolverTarea, resolverCurso, resolverAlias: (t) => anonimo.resolver(t), remoto: MODO_REMOTO }) : null;

// Asistencia: lectura siempre; marcar solo con modo escritura (usa los mismos códigos de confirmación).
registrarAsistencia({ herramienta, moodle, resolverCurso, confirmaciones, escritura: MODO_ESCRITURA });

// Fase 6: modo restringido (cuestionarios). Desactivado por defecto; ver restringido.js.
if (MODO_RESTRINGIDO && confirmaciones) registrarRestringido({ herramienta, moodle, resolverCurso, confirmaciones });

// Varios Moodle: al cambiar de sitio se descartan las acciones preparadas en el anterior.
sitios.alCambiar.push(() => confirmaciones?.pendientes.clear());
// Cada Moodle admite funciones distintas: al cambiar de sitio se vuelve a decidir qué herramientas se ven.
sitios.alCambiar.push(() => {
  for (const ajustar of AJUSTES) ajustar().catch(() => {});
});
if (sitios.lista.length > 1) {
  herramienta("sitios", "Lista los sitios Moodle configurados (p. ej. universidad e instituto) y cuál está activo.", {}, async () =>
    [
      "# Sitios Moodle",
      ...sitios.lista.map((s) => `- ${s.nombre === sitios.activo ? "▶" : " "} ${s.nombre} · ${s.url}`),
      "",
      "Todas las herramientas usan el sitio activo (▶). Cambia con cambiar_sitio.",
    ].join("\n"),
  );
  herramienta(
    "cambiar_sitio",
    "Cambia el sitio Moodle activo. Las acciones preparadas y no confirmadas en el sitio anterior se descartan.",
    { nombre: z.string().describe("Nombre del sitio (ver sitios)") },
    async ({ nombre }) => {
      const s = sitios.usar(nombre);
      const info = await moodle().sitio().catch((e) => ({ error: e.message }));
      return info.error ? `Sitio activo: ${s.nombre} (${s.url}), pero no se pudo conectar: ${info.error}` : `▶ Sitio activo: ${s.nombre} · ${info.sitename} · usuario ${info.fullname}`;
    },
  );
}

if (MODO_REMOTO) {
  // Servidor HTTP para claude.ai (web y móvil): un servidor MCP por sesión.
  const { iniciarRemoto, generarClave } = await import("./remoto.js");
  if (process.argv.includes("--nueva-clave")) {
    console.log(`MOODLE_REMOTO_CLAVE=${generarClave()}`);
    process.exit(0);
  }
  await iniciarRemoto(crearServidor, { escritura: MODO_ESCRITURA, conexion: { sitios, persistencia } });
} else {
  await crearServidor().connect(new StdioServerTransport());
}
