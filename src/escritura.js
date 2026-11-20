// Acciones que MODIFICAN Moodle (entregas, mensajes, foros).
//
// Seguridad:
// - Solo se registran si MOODLE_ESCRITURA=1.
// - Todo va en dos pasos: una herramienta preparar_* que SOLO LEE y comprueba, y que devuelve
//   un resumen con un código; y `confirmar` con ese código, que vuelve a comprobar y ejecuta.
// - Los códigos son de un solo uso y caducan a los 10 minutos.
// - Cada acción ejecutada queda en un historial local (sin el token).

import { randomInt } from "node:crypto";
import { appendFile, mkdir, readFile, realpath, stat } from "node:fs/promises";
import { motivoArchivoBloqueado } from "./seguridad.js";
import { ejecutarAsistencia } from "./asistencia.js";
import { ejecutarRestringido } from "./restringido.js";
import { enlaces } from "./enlaces.js";
import { homedir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { z } from "zod";
import { MoodleError, faltan, fecha, htmlATexto, normalizar } from "./moodle.js";

// ------------------------------------------------------------------ confirmaciones

const TTL_MS = 10 * 60_000;

export class Confirmaciones {
  constructor(ahora = () => Date.now()) {
    this.pendientes = new Map();
    this.ahora = ahora;
  }

  crear(accion) {
    const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I
    let codigo;
    do codigo = Array.from({ length: 6 }, () => alfabeto[randomInt(alfabeto.length)]).join("");
    while (this.pendientes.has(codigo));
    this.pendientes.set(codigo, { ...accion, expira: this.ahora() + TTL_MS });
    return codigo;
  }

  /** Devuelve y elimina la acción (un solo uso). */
  tomar(codigo) {
    const c = String(codigo ?? "").trim().toUpperCase();
    const a = this.pendientes.get(c);
    if (!a) throw new MoodleError("Código de confirmación desconocido o ya usado. Vuelve a preparar la acción.", "confirmacion");
    this.pendientes.delete(c);
    if (a.expira < this.ahora()) throw new MoodleError("El código caducó (10 min). Vuelve a preparar la acción.", "confirmacion");
    return a;
  }
}

// ------------------------------------------------------------------ historial

export const rutaHistorial = () => process.env.MOODLE_HISTORIAL || join(homedir(), ".moodle-student-bridge", "historial.jsonl");

export async function registrar(entrada) {
  const ruta = rutaHistorial();
  await mkdir(dirname(ruta), { recursive: true });
  await appendFile(ruta, JSON.stringify({ fecha: new Date().toISOString(), ...entrada }) + "\n");
}

// ------------------------------------------------------------------ tipos de archivo

// Grupos de tipos de Moodle más usados en tareas (core_filetypes).
const GRUPOS = {
  archive: [".7z", ".bdoc", ".cdoc", ".ddoc", ".gtar", ".tgz", ".gz", ".gzip", ".hqx", ".rar", ".sit", ".tar", ".zip"],
  document: [".doc", ".docx", ".epub", ".gdoc", ".odt", ".ott", ".oth", ".pdf", ".rtf"],
  image: [".ai", ".bmp", ".gdraw", ".gif", ".ico", ".jpe", ".jpeg", ".jpg", ".pct", ".pic", ".pict", ".png", ".svg", ".svgz", ".tif", ".tiff", ".webp", ".heic"],
  presentation: [".gslides", ".odp", ".otp", ".pps", ".ppt", ".pptx", ".pptm", ".potx", ".potm", ".ppam", ".ppsx", ".ppsm", ".pub", ".sxi", ".sti"],
  spreadsheet: [".csv", ".gsheet", ".ods", ".ots", ".xls", ".xlsx", ".xlsm"],
  audio: [".aac", ".aif", ".aiff", ".au", ".flac", ".m4a", ".mp3", ".oga", ".ogg", ".wav", ".wma"],
  video: [".avi", ".flv", ".m4v", ".mkv", ".mov", ".mp4", ".mpeg", ".mpg", ".ogv", ".webm", ".wmv"],
  web_file: [".css", ".htm", ".html", ".js", ".json", ".php", ".xml"],
  html_text: [".htm", ".html", ".txt"],
  text: [".txt", ".md", ".java", ".py", ".c", ".cpp", ".h", ".cs", ".rb", ".sql"],
};

/** "archive,.zip" → { extensiones:Set, desconocidos:[] }. Lista vacía o "*" = cualquier tipo. */
export function tiposPermitidos(lista = "") {
  const partes = lista.split(/[,;\s]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (!partes.length || partes.includes("*")) return null;
  const extensiones = new Set();
  const desconocidos = [];
  for (const p of partes) {
    if (p.startsWith(".")) extensiones.add(p);
    else if (GRUPOS[p]) GRUPOS[p].forEach((e) => extensiones.add(e));
    else desconocidos.push(p);
  }
  return { extensiones, desconocidos, texto: partes.join(", ") };
}

const bytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// ------------------------------------------------------------------ análisis de una tarea

const cfg = (t, plugin, nombre) => t.configs?.find((c) => c.subtype === "assignsubmission" && c.plugin === plugin && c.name === nombre)?.value;

/**
 * Lee todo lo que importa para entregar/editar/borrar una tarea y lo traduce a:
 *  - estado: texto legible del estado de la entrega
 *  - bloqueos: motivos por los que NO se puede hacer la acción
 *  - avisos: cosas que el usuario debe saber antes de confirmar
 * Solo lectura.
 */
export async function analizarTarea(m, t, ahora = Math.floor(Date.now() / 1000)) {
  const s = await m.llamar("mod_assign_get_submission_status", { assignid: t.id });
  const la = s.lastattempt ?? {};
  const grupal = !!t.teamsubmission;
  const sub = (grupal ? la.teamsubmission : la.submission) ?? la.submission ?? null;

  const archivosOn = cfg(t, "file", "enabled") === "1";
  const textoOn = cfg(t, "onlinetext", "enabled") === "1";
  const maxArchivos = Number(cfg(t, "file", "maxfilesubmissions") ?? 0);
  const maxBytes = Number(cfg(t, "file", "maxsubmissionsizebytes") ?? 0) || Number((await m.sitio()).usermaxuploadfilesize ?? 0);
  const tipos = tiposPermitidos(cfg(t, "file", "filetypeslist") ?? "");
  const limitePalabras = Number(cfg(t, "onlinetext", "wordlimit") ?? 0) * (cfg(t, "onlinetext", "wordlimitenabled") === "1" ? 1 : 0);

  const archivosActuales = (sub?.plugins ?? []).flatMap((p) => (p.type === "file" ? (p.fileareas ?? []).flatMap((a) => a.files ?? []) : []));
  const textoActual = (sub?.plugins ?? []).find((p) => p.type === "onlinetext")?.editorfields?.[0]?.text ?? "";

  const vence = la.extensionduedate || t.duedate || 0;
  const corte = t.cutoffdate || 0;
  const corteEfectivo = la.extensionduedate ? Math.max(corte, la.extensionduedate) : corte;

  const status = sub?.status ?? "new";
  const estados = {
    new: "Todavía no se han realizado envíos",
    draft: "Borrador (no enviado para calificar)",
    submitted: "Enviado para calificar",
    reopened: "Reabierta: puedes hacer un nuevo intento",
  };

  const bloqueos = [];
  const avisos = [];
  let disponibilidad;

  if (!archivosOn && !textoOn) {
    disponibilidad = "Esta tarea no requiere que envíes nada en línea (se entrega o evalúa de otra forma).";
    bloqueos.push("La tarea no tiene entrega en línea: no hay nada que enviar desde Moodle.");
  } else if (t.allowsubmissionsfromdate && t.allowsubmissionsfromdate > ahora) {
    disponibilidad = `Aún no se puede entregar: abre el ${fecha(t.allowsubmissionsfromdate)} (${faltan(t.allowsubmissionsfromdate)}).`;
    bloqueos.push(disponibilidad);
  } else if (corteEfectivo && corteEfectivo < ahora) {
    disponibilidad = `Cerrada: la fecha límite fue el ${fecha(corteEfectivo)}. Moodle ya no acepta entregas ni cambios.`;
    bloqueos.push(disponibilidad);
  } else if (la.locked) {
    disponibilidad = "El profesor bloqueó los cambios en esta entrega.";
    bloqueos.push(disponibilidad);
  } else if (la.submissionsenabled === false) {
    disponibilidad = "Moodle no permite entregas en este momento.";
    bloqueos.push(disponibilidad);
  } else if (!la.canedit) {
    disponibilidad =
      status === "submitted"
        ? "Ya enviada para calificar; Moodle no permite editarla (solo el profesor puede reabrirla o devolverla a borrador)."
        : "Moodle no te permite editar esta entrega ahora.";
    bloqueos.push(disponibilidad);
  } else {
    disponibilidad = status === "submitted" ? "Ya enviada, pero aún puedes modificarla." : "Abierta: puedes entregar.";
  }

  if (!bloqueos.length) {
    if (vence && vence < ahora) avisos.push(`⚠ La fecha de entrega (${fecha(vence)}) ya pasó: lo que envíes o cambies quedará marcado como ENTREGA TARDÍA.`);
    if (corteEfectivo && corteEfectivo > ahora) avisos.push(`Fecha límite de corte: ${fecha(corteEfectivo)} (${faltan(corteEfectivo)}). Después no se aceptan cambios.`);
    if (grupal)
      avisos.push(
        `👥 Entrega GRUPAL: lo que hagas reemplaza la entrega de todo tu grupo${t.requireallteammemberssubmit ? ", y todos los miembros deben confirmar el envío" : ""}.`,
      );
    if (la.graded || la.gradingstatus === "graded") avisos.push("⚠ Esta entrega YA FUE CALIFICADA. Modificarla puede hacer que el profesor la revise de nuevo o que la nota no refleje el cambio.");
    if (t.submissiondrafts) avisos.push("Esta tarea usa borradores: se puede guardar como borrador y enviarla para calificar después. Una vez enviada para calificar YA NO podrás editarla.");
    else avisos.push("Esta tarea NO usa borradores: al guardar, la entrega queda enviada directamente para calificar.");
    if (t.attemptreopenmethod && t.attemptreopenmethod !== "none") {
      const max = t.maxattempts > 0 ? `${t.maxattempts} intentos en total` : "intentos ilimitados";
      const como = { manual: "solo si el profesor la reabre", untilpass: "automáticamente si no apruebas", automatic: "automáticamente" }[t.attemptreopenmethod] ?? t.attemptreopenmethod;
      avisos.push(`Intentos: estás en el intento ${(sub?.attemptnumber ?? 0) + 1}; ${max}; se abre un intento nuevo ${como}.`);
    }
    if (t.timelimit || la.timelimit) {
      const lim = t.timelimit || la.timelimit;
      avisos.push(
        sub?.timestarted
          ? `⏱ Tarea con tiempo límite (${Math.round(lim / 60)} min); empezaste el ${fecha(sub.timestarted)}.`
          : `⏱ Tarea con tiempo límite de ${Math.round(lim / 60)} min: al confirmar se INICIA el temporizador y no se puede pausar.`,
      );
    }
    if (t.requiresubmissionstatement) {
      avisos.push(`📜 Requiere aceptar la declaración de entrega: "${htmlATexto(t.submissionstatement ?? "") || "(Moodle no devolvió el texto)"}"`);
    }
    if (t.preventsubmissionnotingroup && grupal && !(la.usergroups?.length)) bloqueos.push("La tarea exige pertenecer a un grupo y no estás en ninguno.");
  }

  return {
    t,
    s,
    la,
    sub,
    grupal,
    status,
    estado: estados[status] ?? status,
    disponibilidad,
    bloqueos,
    avisos,
    archivosOn,
    textoOn,
    maxArchivos,
    maxBytes,
    tipos,
    limitePalabras,
    archivosActuales,
    textoActual,
  };
}

/** Bloque de texto con el estado y las reglas de entrega (lo usa ver_tarea). */
export function describirEntrega(a) {
  const l = [`Estado de la entrega: ${a.estado}`, `¿Se puede entregar?: ${a.disponibilidad}`];
  if (a.archivosOn)
    l.push(
      `Archivos: máx. ${a.maxArchivos || "?"} · hasta ${a.maxBytes ? bytes(a.maxBytes) : "?"} · tipos: ${a.tipos ? a.tipos.texto : "cualquiera"}`,
    );
  if (a.textoOn) l.push(`Texto en línea: sí${a.limitePalabras ? ` (máx. ${a.limitePalabras} palabras)` : ""}`);
  if (a.grupal) l.push("Entrega grupal: sí");
  for (const av of a.avisos) l.push(av);
  return l.join("\n");
}

// ------------------------------------------------------------------ validación de una entrega nueva

/**
 * Valida las rutas locales que se van a subir. Resuelve enlaces simbólicos y rechaza archivos
 * sensibles (claves, .env, carpetas ocultas, datos del MCP o de aplicaciones): así, ni una
 * instrucción maliciosa escondida en un documento puede hacer que se "entregue" un secreto.
 */
export async function leerArchivosLocales(rutas) {
  const salida = [];
  for (const r of rutas) {
    const ruta = resolve(r);
    // Primero la ruta pedida: así ni siquiera se revela si un archivo protegido existe.
    const previo = motivoArchivoBloqueado(ruta);
    if (previo) throw new MoodleError(`⛔ No se puede subir ${basename(ruta)} por seguridad: ${previo}`, "archivo_bloqueado");
    let real, info;
    try {
      real = await realpath(ruta);
      info = await stat(real);
    } catch {
      throw new MoodleError(`No existe el archivo: ${ruta}`);
    }
    if (!info.isFile()) throw new MoodleError(`No es un archivo: ${ruta}`);
    const motivo = motivoArchivoBloqueado(real);
    if (motivo) throw new MoodleError(`⛔ No se puede subir ${basename(ruta)} por seguridad: ${motivo}`, "archivo_bloqueado");
    salida.push({ ruta: real, nombre: basename(ruta), tamano: info.size });
  }
  return salida;
}

/**
 * Junta los archivos a entregar desde sus tres orígenes posibles:
 *  - rutas locales (solo en modo local; con las protecciones de leerArchivosLocales)
 *  - una subida hecha desde el celular con preparar_subida (modo remoto)
 *  - "Mis archivos privados" de Moodle
 * Cada elemento trae `obtener()` para leer los bytes recién al confirmar.
 */
export async function reunirArchivos(m, { archivos = [], subida, privados = [] } = {}) {
  const salida = [];
  for (const f of await leerArchivosLocales(archivos)) salida.push({ ...f, origen: "local", obtener: () => readFile(f.ruta) });
  if (subida)
    for (const f of enlaces.archivosDe(subida)) salida.push({ nombre: f.nombre, tamano: f.tamano, origen: "subida", obtener: async () => f.datos });
  if (privados.length) {
    const lista = await m.archivosPrivados();
    for (const p of privados) {
      const q = normalizar(p.replace(/^\/+/, ""));
      let hallados = lista.filter((f) => normalizar(f.ruta.replace(/^\/+/, "")) === q || normalizar(f.filename) === q);
      if (!hallados.length) hallados = lista.filter((f) => normalizar(f.ruta).includes(q));
      if (!hallados.length) throw new MoodleError(`No encontré "${p}" en tus archivos privados. Usa archivos_privados para ver la lista.`);
      if (hallados.length > 1) throw new MoodleError(`"${p}" coincide con varios archivos privados: ${hallados.map((f) => f.ruta).join(", ")}.`);
      const f = hallados[0];
      salida.push({ nombre: f.filename, tamano: f.filesize, origen: "privado", obtener: () => m.bajar(f.fileurl) });
    }
  }
  return salida;
}

/** Comprueba archivos/texto contra las reglas de la tarea. Devuelve problemas (bloqueos) y avisos. */
export function validarContenido(a, { archivosNuevos = [], modo = "reemplazar", texto }) {
  const problemas = [];
  const avisos = [];
  const finales = modo === "agregar" ? [...a.archivosActuales.map((f) => ({ nombre: f.filename, tamano: f.filesize })), ...archivosNuevos] : archivosNuevos;

  if (archivosNuevos.length && !a.archivosOn) problemas.push("Esta tarea no acepta archivos.");
  if (texto !== undefined && !a.textoOn) problemas.push("Esta tarea no acepta texto en línea.");
  if (a.archivosOn) {
    if (a.maxArchivos && finales.length > a.maxArchivos)
      problemas.push(`La tarea acepta como máximo ${a.maxArchivos} archivo(s) y quedarían ${finales.length}.`);
    for (const f of archivosNuevos) {
      if (a.maxBytes && f.tamano > a.maxBytes) problemas.push(`${f.nombre} pesa ${bytes(f.tamano)}; el máximo es ${bytes(a.maxBytes)}.`);
      if (f.tamano === 0) problemas.push(`${f.nombre} está vacío.`);
      if (a.tipos) {
        const ext = extname(f.nombre).toLowerCase();
        if (!a.tipos.extensiones.has(ext)) {
          if (a.tipos.desconocidos.length) avisos.push(`No pude verificar si ${ext || "(sin extensión)"} está permitido (tipos: ${a.tipos.texto}).`);
          else problemas.push(`${f.nombre}: tipo ${ext || "(sin extensión)"} no permitido. Permitidos: ${a.tipos.texto}.`);
        }
      }
    }
    const nombres = finales.map((f) => f.nombre.toLowerCase());
    if (new Set(nombres).size !== nombres.length) problemas.push("Habría dos archivos con el mismo nombre.");
  }
  if (texto !== undefined && a.limitePalabras) {
    const palabras = htmlATexto(texto).split(/\s+/).filter(Boolean).length;
    if (palabras > a.limitePalabras) problemas.push(`El texto tiene ${palabras} palabras; el límite es ${a.limitePalabras}.`);
  }
  const textoFinal = texto !== undefined ? texto : a.textoActual;
  if (!finales.length && !htmlATexto(textoFinal ?? "").trim()) problemas.push("La entrega quedaría vacía.");

  if (modo === "reemplazar" && archivosNuevos.length && a.archivosActuales.length)
    avisos.push(`Se ELIMINARÁN los archivos actuales: ${a.archivosActuales.map((f) => f.filename).join(", ")}.`);
  if (texto !== undefined && htmlATexto(a.textoActual).trim()) avisos.push("Se REEMPLAZARÁ el texto en línea actual.");
  return { problemas, avisos, finales };
}

// ------------------------------------------------------------------ registro de herramientas

/**
 * @param herramienta  función de index.js que registra una tool
 * @param moodle       () => instancia Moodle
 * @param resolverTarea, resolverCurso  helpers de index.js
 */
export function registrarEscritura({ herramienta, moodle, resolverTarea, resolverCurso, resolverAlias = () => null, remoto = false, confirmaciones = new Confirmaciones() }) {
  const lineas = (titulo, items) => (items.length ? [`\n${titulo}`, ...items.map((i) => `- ${i}`)] : []);

  const pie = (codigo) =>
    `\n\nCódigo de confirmación: ${codigo} (válido 10 min, un solo uso).\n` +
    "NO se ha hecho ningún cambio todavía. Muéstrale este resumen al usuario y llama a `confirmar` con el código SOLO si el usuario lo aprueba explícitamente.";

  // ---------------- entregas

  herramienta(
    "preparar_entrega",
    "PASO 1 de 2 para entregar o editar una tarea. Solo comprueba (no cambia nada): estado, fechas, intentos, entrega grupal, tipos y tamaño de archivos. Devuelve un resumen y un código para `confirmar`.",
    {
      tarea: z.string().describe("Id o nombre de la tarea"),
      curso: z.string().optional(),
      archivos: z.array(z.string()).optional().describe(remoto ? "No disponible en remoto: usa subida o privados" : "Rutas locales de los archivos a entregar"),
      subida: z.string().optional().describe("Id de una subida hecha con preparar_subida, o 'ultima' para la más reciente"),
      privados: z.array(z.string()).optional().describe("Nombres de archivos de 'Mis archivos privados' de Moodle (ver archivos_privados)"),
      texto: z.string().optional().describe("Texto en línea (HTML o texto plano), si la tarea lo admite"),
      modo: z.enum(["reemplazar", "agregar"]).default("reemplazar").describe("reemplazar los archivos actuales o agregarlos a los existentes"),
      enviar_para_calificar: z.boolean().default(true).describe("En tareas con borradores: además de guardar, enviarla para calificar"),
    },
    async ({ tarea, curso, archivos = [], subida, privados = [], texto, modo = "reemplazar", enviar_para_calificar = true }) => {
      if (!archivos.length && !subida && !privados.length && texto === undefined) throw new MoodleError("Indica archivos, una subida, archivos privados y/o texto para entregar.");
      if (remoto && archivos.length)
        throw new MoodleError("En modo remoto no se pueden leer archivos del dispositivo: usa preparar_subida (enlace para subir desde el celular) o tus archivos privados de Moodle.");
      const t = await resolverTarea(tarea, curso);
      const a = await analizarTarea(moodle(), t);
      const idSubida = subida ? (subida === "ultima" ? enlaces.ultimaSubidaConArchivos() : subida) : undefined;
      if (subida && !idSubida) throw new MoodleError("No hay ninguna subida con archivos. Crea una con preparar_subida y sube el archivo.");
      const nuevos = await reunirArchivos(moodle(), { archivos, subida: idSubida, privados });
      const v = validarContenido(a, { archivosNuevos: nuevos, modo, texto });
      const bloqueos = [...a.bloqueos, ...v.problemas];

      const r = [
        `# Preparar entrega: ${t.name}`,
        `Curso: ${t.curso}`,
        `Vence: ${fecha(t.duedate)}${t.duedate ? ` (${faltan(t.duedate)})` : ""}`,
        `Estado actual: ${a.estado}`,
        `Disponibilidad: ${a.disponibilidad}`,
        ...lineas("Quedará así:", [
          ...(a.archivosOn ? [`Archivos (${v.finales.length}): ${v.finales.map((f) => `${f.nombre} (${bytes(f.tamano ?? 0)})`).join(", ") || "ninguno"}`] : []),
          ...(texto !== undefined ? [`Texto en línea: ${htmlATexto(texto).slice(0, 200)}${texto.length > 200 ? "…" : ""}`] : []),
          t.submissiondrafts
            ? enviar_para_calificar
              ? "Se guardará y se ENVIARÁ PARA CALIFICAR (después no podrás editarla)."
              : "Se guardará como BORRADOR (no se envía para calificar)."
            : "Se guardará y quedará enviada para calificar (la tarea no usa borradores).",
        ]),
        ...lineas("⚠ Avisos:", [...a.avisos, ...v.avisos]),
      ];
      if (bloqueos.length) return [...r, ...lineas("⛔ No se puede hacer:", bloqueos), "\nNo se generó código de confirmación."].join("\n");

      const codigo = confirmaciones.crear({
        tipo: "entrega",
        assignid: t.id,
        nombre: t.name,
        archivos: nuevos.filter((f) => f.origen === "local").map((f) => f.ruta),
        subida: idSubida,
        privados,
        texto,
        modo,
        enviar: !!(t.submissiondrafts && enviar_para_calificar),
        requiereDeclaracion: !!t.requiresubmissionstatement,
      });
      return r.join("\n") + (t.requiresubmissionstatement ? "\n\nAl confirmar hay que pasar aceptar_declaracion=true (el usuario debe aceptarla)." : "") + pie(codigo);
    },
  );

  // ---------------- subir desde el celular (solo remoto)

  if (remoto)
    herramienta(
      "preparar_subida",
      "Modo remoto: crea un enlace temporal (30 min, un solo uso) a una página donde el usuario elige el archivo desde su celular o computadora. La página ya aplica las reglas de la tarea (tipos, tamaño, cantidad). Subir NO entrega: después usa preparar_entrega con subida.",
      { tarea: z.string().describe("Id o nombre de la tarea"), curso: z.string().optional() },
      async ({ tarea, curso }) => {
        const t = await resolverTarea(tarea, curso);
        const a = await analizarTarea(moodle(), t);
        if (a.bloqueos.length) return [`# ${t.name}`, ...lineas("⛔ No se puede entregar:", a.bloqueos)].join("\n");
        if (!a.archivosOn) return `⛔ "${t.name}" no acepta archivos${a.textoOn ? " (solo texto en línea: usa preparar_entrega con texto)" : ""}.`;
        const extensiones = a.tipos && !a.tipos.desconocidos.length ? [...a.tipos.extensiones] : null;
        const l = enlaces.subida({ tarea: t.name, curso: t.curso, extensiones, maxBytes: a.maxBytes || 25 * 1048576, maxArchivos: a.maxArchivos || 1 });
        return [
          `# Subir archivo para: ${t.name}`,
          `📤 [Elegir y subir el archivo](${l.url})`,
          `Reglas: ${extensiones ? extensiones.join(", ") : "cualquier tipo"} · hasta ${bytes(a.maxBytes || 25 * 1048576)} · máx. ${a.maxArchivos || 1} archivo(s).`,
          ...lineas("⚠ Avisos de la tarea:", a.avisos),
          "",
          `Id de la subida: ${l.id}`,
          "Enlace privado, de un solo uso y válido 30 min. Muéstraselo al usuario. Cuando diga que ya subió el archivo, llama a preparar_entrega con subida=<id> (o 'ultima').",
        ].join("\n");
      },
    );

  herramienta(
    "preparar_borrado_entrega",
    "PASO 1 de 2 para ELIMINAR tu entrega de una tarea (archivos y texto). Solo comprueba; devuelve un resumen y un código para `confirmar`.",
    { tarea: z.string(), curso: z.string().optional() },
    async ({ tarea, curso }) => {
      const t = await resolverTarea(tarea, curso);
      const a = await analizarTarea(moodle(), t);
      const bloqueos = [...a.bloqueos];
      if (a.status === "new" && !a.archivosActuales.length && !htmlATexto(a.textoActual).trim()) bloqueos.push("No hay ninguna entrega que borrar.");
      const avisos = [...a.avisos.filter((x) => !/borradores|Intentos|GRUPAL|tiempo límite/.test(x))];
      const ahora = Date.now() / 1000;
      if (t.cutoffdate && t.cutoffdate > ahora) avisos.push(`Si la borras, podrás volver a entregar solo hasta el ${fecha(t.cutoffdate)}.`);
      if (t.duedate && t.duedate < ahora) avisos.push("⚠ La fecha de entrega ya pasó: si vuelves a entregar, quedará como TARDÍA.");
      if (a.grupal) avisos.push("👥 Se borrará la entrega de TODO tu grupo.");
      const r = [
        `# Eliminar entrega: ${t.name}`,
        `Curso: ${t.curso}`,
        `Estado actual: ${a.estado}`,
        ...lineas("Se eliminará:", [
          ...a.archivosActuales.map((f) => `${f.filename} (${bytes(f.filesize ?? 0)})`),
          ...(htmlATexto(a.textoActual).trim() ? ["el texto en línea"] : []),
        ]),
        ...lineas("⚠ Avisos:", avisos),
        "\nEsta acción NO se puede deshacer desde Moodle.",
      ];
      if (bloqueos.length) return [...r, ...lineas("⛔ No se puede hacer:", bloqueos), "\nNo se generó código de confirmación."].join("\n");
      const codigo = confirmaciones.crear({ tipo: "borrar_entrega", assignid: t.id, nombre: t.name });
      return r.join("\n") + pie(codigo);
    },
  );

  // ---------------- mensajes

  async function resolverDestinatario(destinatario) {
    const m = moodle();
    const { userid } = await m.sitio();
    const d = String(destinatario).trim();
    if (/^(yo|mi|mí|me|self|a mi mismo|a mí mismo)$/i.test(d)) {
      const c = await m.llamar("core_message_get_self_conversation", { userid });
      return { conversacion: c.id, nombre: "tú mismo (notas personales)", propio: true };
    }
    const convs = await m.conversaciones(50);
    // Modo anónimo: el usuario (o el asistente) puede escribir a alguien por su alias.
    const porAlias = resolverAlias(d);
    if (porAlias) {
      const c = convs.find((cv) => cv.members.some((x) => x.id === porAlias.id) && cv.members.length <= 2);
      return c ? { conversacion: c.id, nombre: porAlias.fullname } : { usuario: porAlias.id, nombre: porAlias.fullname };
    }
    if (/^\d+$/.test(d)) {
      const c = convs.find((c) => c.id === Number(d));
      if (c) return { conversacion: c.id, nombre: c.name || c.members.filter((x) => x.id !== userid).map((x) => x.fullname).join(", ") };
    }
    const q = normalizar(d);
    const enConv = convs.flatMap((c) => c.members.filter((x) => x.id !== userid && normalizar(x.fullname).includes(q)).map((x) => ({ ...x, conv: c.id })));
    const unicos = [...new Map(enConv.map((x) => [x.id, x])).values()];
    if (unicos.length === 1) return { conversacion: unicos[0].conv, usuario: unicos[0].id, nombre: unicos[0].fullname };
    const r = await m.llamar("core_message_message_search_users", { userid, search: d, limitfrom: 0, limitnum: 10 });
    const todos = [...(r.contacts ?? []), ...(r.noncontacts ?? [])];
    if (todos.length === 1) return { usuario: todos[0].id, nombre: todos[0].fullname };
    if (!todos.length && !unicos.length) throw new MoodleError(`No encontré a "${d}". Usa parte del nombre como aparece en Moodle.`);
    const lista = (unicos.length > 1 ? unicos : todos).map((x) => `- ${x.fullname} (id ${x.id})`).join("\n");
    throw new MoodleError(`"${d}" coincide con varias personas:\n${lista}\nSé más específico.`);
  }

  herramienta(
    "preparar_mensaje",
    "PASO 1 de 2 para enviar un mensaje privado de Moodle. Destinatario: 'yo' (tus notas personales), un id de conversación o parte del nombre. Solo comprueba; devuelve vista previa y código.",
    { destinatario: z.string(), texto: z.string().min(1).max(4000) },
    async ({ destinatario, texto }) => {
      const d = await resolverDestinatario(destinatario);
      const codigo = confirmaciones.crear({ tipo: "mensaje", ...d, texto });
      return [
        "# Enviar mensaje",
        `Para: ${d.nombre}`,
        `Texto:\n${texto}`,
        ...(d.propio ? [] : ["\n⚠ El destinatario recibirá una notificación (y posiblemente un correo). Un mensaje enviado no se puede retirar del lado del destinatario."]),
      ].join("\n") + pie(codigo);
    },
  );

  // ---------------- foros

  async function postInfo(postid) {
    const r = await moodle().llamar("mod_forum_get_discussion_post", { postid });
    return r.post;
  }

  herramienta(
    "preparar_publicacion_foro",
    "PASO 1 de 2 para publicar en un foro: responder a una discusión (discusion o responder_a) o abrir una nueva (foro). Solo comprueba; devuelve vista previa y código.",
    {
      discusion: z.number().int().optional().describe("Id de la discusión a la que responder (responde al mensaje inicial)"),
      responder_a: z.number().int().optional().describe("Id de un mensaje concreto al que responder"),
      foro: z.number().int().optional().describe("Id del foro donde abrir una discusión nueva"),
      asunto: z.string().optional(),
      texto: z.string().min(1),
    },
    async ({ discusion, responder_a, foro, asunto, texto }) => {
      const m = moodle();
      if ([discusion, responder_a, foro].filter((x) => x !== undefined).length !== 1) throw new MoodleError("Indica solo uno: discusion, responder_a o foro.");
      if (foro !== undefined) {
        const f = (await m.foros()).find((x) => x.id === foro);
        if (!f) throw new MoodleError(`No encontré el foro ${foro} en tus cursos.`);
        const puede = await m.llamar("mod_forum_can_add_discussion", { forumid: foro });
        if (!puede.status) return `⛔ No puedes abrir discusiones en "${f.name}".`;
        if (!asunto) throw new MoodleError("Una discusión nueva necesita asunto.");
        const codigo = confirmaciones.crear({ tipo: "foro_nueva", foro, asunto, texto, nombre: f.name });
        return [`# Nueva discusión en "${f.name}"`, `Asunto: ${asunto}`, `Texto:\n${texto}`, "\n⚠ Todos los suscritos al foro (normalmente el curso completo) recibirán una notificación."].join("\n") + pie(codigo);
      }
      let padre;
      if (responder_a !== undefined) padre = await postInfo(responder_a);
      else {
        const r = await m.llamar("mod_forum_get_discussion_posts", { discussionid: discusion, sortby: "created", sortdirection: "ASC" });
        padre = r.posts.find((p) => !p.parentid) ?? r.posts[0];
      }
      if (!padre) throw new MoodleError("No encontré el mensaje al que responder.");
      if (padre.capabilities && padre.capabilities.reply === false) return "⛔ No puedes responder en esta discusión (cerrada, bloqueada o sin permiso).";
      const asuntoFinal = asunto ?? (padre.subject?.startsWith("Re:") ? padre.subject : `Re: ${padre.subject}`);
      const codigo = confirmaciones.crear({ tipo: "foro_respuesta", postid: padre.id, asunto: asuntoFinal, texto, nombre: padre.subject });
      return [
        `# Responder en el foro`,
        `A: "${padre.subject}" de ${padre.author?.fullname ?? "?"}`,
        `Asunto: ${asuntoFinal}`,
        `Texto:\n${texto}`,
        "\n⚠ La respuesta será visible para el curso. Normalmente solo puedes editarla o borrarla durante 30 minutos.",
      ].join("\n") + pie(codigo);
    },
  );

  herramienta(
    "preparar_edicion_foro",
    "PASO 1 de 2 para editar un mensaje tuyo en un foro. Solo comprueba permisos; devuelve vista previa y código.",
    { mensaje: z.number().int().describe("Id del mensaje (post)"), texto: z.string().min(1), asunto: z.string().optional() },
    async ({ mensaje, texto, asunto }) => {
      const p = await postInfo(mensaje);
      if (!p.capabilities?.edit) return "⛔ No puedes editar este mensaje (no es tuyo o ya pasó el tiempo de edición).";
      const codigo = confirmaciones.crear({ tipo: "foro_editar", postid: p.id, asunto: asunto ?? p.subject, texto, nombre: p.subject });
      return [
        `# Editar mensaje "${p.subject}"`,
        `Texto actual:\n${htmlATexto(p.message).slice(0, 500)}`,
        `\nTexto nuevo:\n${texto}`,
      ].join("\n") + pie(codigo);
    },
  );

  herramienta(
    "preparar_borrado_foro",
    "PASO 1 de 2 para borrar un mensaje tuyo de un foro. Si es el mensaje inicial se borra la discusión completa. Solo comprueba; devuelve código.",
    { mensaje: z.number().int().describe("Id del mensaje (post)") },
    async ({ mensaje }) => {
      const p = await postInfo(mensaje);
      if (!p.capabilities?.delete) return "⛔ No puedes borrar este mensaje (no es tuyo, tiene respuestas o ya pasó el tiempo permitido).";
      const inicial = !p.parentid;
      const codigo = confirmaciones.crear({ tipo: "foro_borrar", postid: p.id, nombre: p.subject });
      return [
        `# Borrar mensaje "${p.subject}"`,
        htmlATexto(p.message).slice(0, 300),
        inicial ? "\n⚠ Es el mensaje INICIAL: se borrará la discusión completa con todas sus respuestas." : "",
        "\nNo se puede deshacer.",
      ].join("\n") + pie(codigo);
    },
  );

  // ---------------- confirmar

  herramienta(
    "confirmar",
    "PASO 2: ejecuta una acción preparada con preparar_*. Úsala SOLO cuando el usuario haya aprobado explícitamente el resumen. Vuelve a comprobar todo antes de ejecutar.",
    {
      codigo: z.string().describe("Código devuelto por preparar_*"),
      aceptar_declaracion: z.boolean().optional().describe("Solo si la tarea exige declaración de entrega y el usuario la acepta"),
    },
    async ({ codigo, aceptar_declaracion }) => {
      const acc = confirmaciones.tomar(codigo);
      const m = moodle();
      try {
        const res = await ejecutar(m, acc, { aceptar_declaracion, resolverTarea });
        await registrar({ accion: acc.tipo, objetivo: acc.nombre, resultado: "ok", detalle: res.detalle });
        return res.texto;
      } catch (e) {
        await registrar({ accion: acc.tipo, objetivo: acc.nombre, resultado: "error", error: e.message }).catch(() => {});
        throw e;
      }
    },
  );

  herramienta(
    "historial_acciones",
    "Muestra las últimas acciones de escritura ejecutadas (entregas, mensajes, foros) desde este equipo.",
    { limite: z.number().int().min(1).max(100).default(20) },
    async ({ limite = 20 }) => {
      let txt;
      try {
        txt = await readFile(rutaHistorial(), "utf8");
      } catch {
        return "Todavía no hay acciones registradas.";
      }
      const filas = txt.trim().split("\n").filter(Boolean).slice(-limite).reverse().map((l) => JSON.parse(l));
      return filas.map((f) => `- ${f.fecha} · ${f.accion} · ${f.objetivo ?? ""} · ${f.resultado}${f.error ? ` (${f.error})` : ""}`).join("\n");
    },
  );

  return confirmaciones;
}

// ------------------------------------------------------------------ ejecución

export async function ejecutar(m, acc, { aceptar_declaracion, resolverTarea } = {}) {
  switch (acc.tipo) {
    case "entrega":
      return ejecutarEntrega(m, acc, { aceptar_declaracion, resolverTarea });
    case "borrar_entrega": {
      const t = await resolverTarea(String(acc.assignid));
      const a = await analizarTarea(m, t);
      if (a.bloqueos.length) throw new MoodleError(`Cancelado, la situación cambió: ${a.bloqueos.join(" ")}`);
      const { userid } = await m.sitio();
      const r = await m.llamar("mod_assign_remove_submission", { userid, assignid: acc.assignid });
      if (r.status === false || r.warnings?.length) throw new MoodleError(`Moodle no eliminó la entrega: ${r.warnings?.map((w) => w.message).join("; ") || "sin detalle"}`);
      m._cache.clear();
      const despues = await analizarTarea(m, t);
      return { texto: `✔ Entrega eliminada de "${acc.nombre}". Estado ahora: ${despues.estado}.`, detalle: { assignid: acc.assignid } };
    }
    case "quiz_iniciar":
    case "quiz_enviar":
      return ejecutarRestringido(m, acc);
    case "asistencia":
      return ejecutarAsistencia(m, acc);
    case "mensaje": {
      let r;
      if (acc.conversacion) r = await m.llamar("core_message_send_messages_to_conversation", { conversationid: acc.conversacion, messages: [{ text: acc.texto, textformat: 2 }] });
      else r = await m.llamar("core_message_send_instant_messages", { messages: [{ touserid: acc.usuario, text: acc.texto, textformat: 2 }] });
      const enviado = Array.isArray(r) ? r[0] : r;
      if (enviado?.errormessage || enviado?.msgid === -1) throw new MoodleError(`Moodle rechazó el mensaje: ${enviado.errormessage}`);
      return { texto: `✔ Mensaje enviado a ${acc.nombre}.`, detalle: { conversacion: acc.conversacion, usuario: acc.usuario, msgid: enviado?.id ?? enviado?.msgid } };
    }
    case "foro_respuesta": {
      const r = await m.llamar("mod_forum_add_discussion_post", { postid: acc.postid, subject: acc.asunto, message: acc.texto, messageformat: 2 });
      return { texto: `✔ Respuesta publicada (id ${r.postid}).`, detalle: { postid: r.postid } };
    }
    case "foro_nueva": {
      const r = await m.llamar("mod_forum_add_discussion", { forumid: acc.foro, subject: acc.asunto, message: acc.texto, messageformat: 2 });
      return { texto: `✔ Discusión creada (id ${r.discussionid}).`, detalle: { discussionid: r.discussionid } };
    }
    case "foro_editar": {
      const r = await m.llamar("mod_forum_update_discussion_post", { postid: acc.postid, subject: acc.asunto, message: acc.texto, messageformat: 2 });
      if (!r.status) throw new MoodleError(`Moodle no editó el mensaje: ${r.warnings?.map((w) => w.message).join("; ") || "sin detalle"}`);
      return { texto: "✔ Mensaje editado.", detalle: { postid: acc.postid } };
    }
    case "foro_borrar": {
      const r = await m.llamar("mod_forum_delete_post", { postid: acc.postid });
      if (!r.status) throw new MoodleError(`Moodle no borró el mensaje: ${r.warnings?.map((w) => w.message).join("; ") || "sin detalle"}`);
      return { texto: "✔ Mensaje borrado.", detalle: { postid: acc.postid } };
    }
    default:
      throw new MoodleError(`Acción desconocida: ${acc.tipo}`);
  }
}

async function ejecutarEntrega(m, acc, { aceptar_declaracion, resolverTarea }) {
  if (acc.requiereDeclaracion && !aceptar_declaracion)
    throw new MoodleError("Esta tarea exige aceptar la declaración de entrega: vuelve a llamar a confirmar con aceptar_declaracion=true si el usuario la acepta. (El código ya se usó: prepara la entrega de nuevo.)");

  // 1. Revalidar con datos frescos: si algo cambió desde preparar_entrega, se cancela.
  m._cache.clear();
  const t = await resolverTarea(String(acc.assignid));
  const a = await analizarTarea(m, t);
  const nuevos = await reunirArchivos(m, acc);
  const v = validarContenido(a, { archivosNuevos: nuevos, modo: acc.modo, texto: acc.texto });
  const bloqueos = [...a.bloqueos, ...v.problemas];
  if (bloqueos.length) throw new MoodleError(`Cancelado, no se envió nada: ${bloqueos.join(" ")}`);

  // 2. Tareas con tiempo límite: hay que iniciar el intento.
  if ((t.timelimit || a.la.timelimit) && !a.sub?.timestarted) {
    const r = await m.llamar("mod_assign_start_submission", { assignid: t.id });
    if (r.warnings?.length) throw new MoodleError(`No se pudo iniciar el intento: ${r.warnings.map((w) => w.message).join("; ")}`);
  }

  // 3. Subir archivos al borrador privado. Moodle reemplaza todos los archivos de la entrega con
  //    los del borrador, así que en modo "agregar" (o si solo cambia el texto) se vuelven a subir los actuales.
  const plugindata = {};
  if (a.archivosOn) {
    const conservar = acc.modo === "agregar" || !nuevos.length ? a.archivosActuales : [];
    const subir = [];
    for (const f of conservar) subir.push({ nombre: f.filename, datos: await m.bajar(f.fileurl) });
    for (const f of nuevos) subir.push({ nombre: f.nombre, datos: await f.obtener() });
    const itemid = subir.length
      ? await m.subirBorrador(subir)
      : (await m.llamar("core_files_get_unused_draft_itemid", {})).itemid;
    plugindata.files_filemanager = itemid;
  }
  if (a.textoOn) {
    const { itemid } = await m.llamar("core_files_get_unused_draft_itemid", {});
    plugindata.onlinetext_editor = { text: acc.texto !== undefined ? acc.texto : a.textoActual, format: 1, itemid };
  }

  // 4. Guardar la entrega.
  const avisosGuardar = await m.llamar("mod_assign_save_submission", { assignmentid: t.id, plugindata });
  if (Array.isArray(avisosGuardar) && avisosGuardar.length) throw new MoodleError(`Moodle no guardó la entrega: ${avisosGuardar.map((w) => w.message ?? w.item).join("; ")}`);

  // 5. En tareas con borradores, enviar para calificar si se pidió.
  if (acc.enviar) {
    const w = await m.llamar("mod_assign_submit_for_grading", { assignmentid: t.id, acceptsubmissionstatement: !!aceptar_declaracion });
    if (Array.isArray(w) && w.length) throw new MoodleError(`Se guardó como borrador, pero no se pudo enviar para calificar: ${w.map((x) => x.message ?? x.item).join("; ")}`);
  }

  // La subida temporal ya no hace falta: se borra de la memoria del servidor.
  if (acc.subida) enlaces.borrar(acc.subida);

  // 6. Verificar lo que quedó en Moodle.
  m._cache.clear();
  const despues = await analizarTarea(m, t);
  const archivos = despues.archivosActuales.map((f) => f.filename).join(", ") || "ninguno";
  return {
    texto: `✔ Entrega guardada en "${t.name}".\nEstado ahora: ${despues.estado}\nArchivos en Moodle: ${archivos}\nRevísala en: ${m.url}/mod/assign/view.php?id=${t.cmid}`,
    detalle: { assignid: t.id, estado: despues.status, archivos: despues.archivosActuales.map((f) => f.filename) },
  };
}
