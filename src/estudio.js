// Fase 2: herramientas para estudiar (todas de solo lectura en Moodle).
//   revisar_intento · ver_actividad · novedades · descargar_materiales · buscar

import { mkdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { zipSync } from "fflate";
import { enlaces } from "./enlaces.js";
import { z } from "zod";
import { extractText, getDocumentProxy } from "unpdf";
import { MoodleError, fecha, hace, htmlATexto, normalizar, textoOffice } from "./moodle.js";
import { dentroDe } from "./seguridad.js";

const MAX_TEXTO = 60_000;
const recortar = (t, max = MAX_TEXTO) => (t.length > max ? `${t.slice(0, max)}\n\n[Recortado]` : t);

// ------------------------------------------------------------------ revisión de cuestionarios

/**
 * Convierte el HTML de una pregunta revisada en texto: enunciado, opciones con la marcada como [x],
 * respuestas escritas y la retroalimentación que el profesor permita ver.
 */
export function parsearPregunta(html = "") {
  const h = html.replace(/\r/g, "");
  const iTexto = h.indexOf('class="qtext"');
  const iResp = h.indexOf('class="ablock');
  const iOutcome = h.search(/class="(outcome|im-feedback)/);
  const iFin = h.search(/<script/i);
  // Corta desde el fin de la etiqueta que contiene `a` hasta el inicio de la etiqueta que contiene `b`.
  const corte = (a, b) => (a < 0 ? "" : h.slice(h.indexOf(">", a) + 1, b > a ? h.lastIndexOf("<", b) : undefined));

  const enunciado = htmlATexto(corte(iTexto, iResp > 0 ? iResp : iOutcome).replace(/<input[^>]*>/gi, ""));
  const marcarRespuestas = (s) =>
    s
      .replace(/<legend[\s\S]*?<\/legend>/gi, "")
      .replace(/<input[^>]*type="(?:radio|checkbox)"[^>]*>/gi, (m) => (/checked/i.test(m) ? "\n[x] " : "\n[ ] "))
      .replace(/<input[^>]*type="text"[^>]*value="([^"]*)"[^>]*>/gi, " «$1» ")
      .replace(/<input[^>]*>/gi, "")
      .replace(/<option[^>]*selected[^>]*>([\s\S]*?)<\/option>/gi, " «$1» ")
      .replace(/<option[^>]*>[\s\S]*?<\/option>/gi, "")
      .replace(/<i[^>]*title="([^"]+)"[^>]*>(?:<\/i>)?/gi, " ($1)")
      .replace(/<span class="answernumber">([^<]*)<\/span>/gi, "$1");
  const respuesta = iResp >= 0 ? htmlATexto(marcarRespuestas(corte(iResp, iOutcome > iResp ? iOutcome : iFin))).replace(/\n{2,}/g, "\n") : "";
  const retro = iOutcome >= 0 ? htmlATexto(corte(iOutcome, iFin).replace(/<h4[^>]*accesshide[^>]*>[\s\S]*?<\/h4>/gi, "")) : "";
  return { enunciado, respuesta, retro };
}

// ------------------------------------------------------------------ utilidades de módulos

async function modulosDe(m, cursos) {
  const salida = [];
  await Promise.all(
    cursos.map(async (c) => {
      const secciones = await m.contenidosCurso(c.id);
      secciones.forEach((s, i) => s.modules.forEach((mod) => salida.push({ ...mod, curso: c, seccion: s.name?.trim() || `Sección ${i}`, nseccion: i })));
    }),
  );
  return salida;
}

/** Nombre seguro para carpeta/archivo en Windows, macOS y Linux. */
export function nombreSeguro(s = "", max = 120) {
  const limpio = String(s)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/^\.+/, "_")
    .replace(/[. ]+$/, "")
    .trim()
    .slice(0, max);
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(limpio) || !limpio ? `_${limpio}` : limpio;
}

/** Texto de un archivo de Moodle (PDF, Office, HTML, texto) para leer o buscar. */
async function textoDeArchivo(m, f) {
  const datos = await m.bajar(f.fileurl);
  const ext = extname(f.filename ?? "").toLowerCase();
  if (ext === ".pdf" || /pdf/.test(f.mimetype ?? "")) {
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(datos)), { mergePages: true });
    return text;
  }
  const office = textoOffice(datos, f.filename);
  if (office) return office.texto;
  if (/^\.(html?|txt|md|csv|json|xml|java|py|c|cpp|js)$/.test(ext) || /^text\//.test(f.mimetype ?? ""))
    return ext.startsWith(".htm") ? htmlATexto(datos.toString("utf8")) : datos.toString("utf8");
  return null;
}

// ------------------------------------------------------------------ búsqueda

const VACIAS = new Set("de del la las el los y o a en un una unos unas para por con sin que se su sus al lo es como mas más the of and to in".split(" "));

/**
 * Buscador tolerante a tildes y mayúsculas. coincide() devuelve 2 si aparece la frase completa,
 * 1 si aparecen todas las palabras importantes por separado y 0 si no coincide.
 */
export function crearBuscador(consulta) {
  const frase = normalizar(consulta).replace(/\s+/g, " ").trim();
  const palabras = frase.split(" ").filter((t) => t.length > 1 && !VACIAS.has(t));
  const terminos = palabras.length ? palabras : frase.split(" ").filter(Boolean);
  const clave = [...terminos].sort((a, b) => b.length - a.length)[0] ?? frase;
  const coincide = (txt = "") => {
    const n = normalizar(txt).replace(/\s+/g, " ");
    if (frase && n.includes(frase)) return 2;
    return terminos.every((t) => n.includes(t)) ? 1 : 0;
  };
  const fragmento = (txt = "") => {
    const plano = txt.replace(/\s+/g, " ");
    const n = normalizar(plano);
    let i = n.indexOf(frase);
    if (i < 0) i = n.indexOf(clave);
    return i < 0 ? plano.slice(0, 160) : `${i > 80 ? "…" : ""}${plano.slice(Math.max(0, i - 80), i + 160)}…`;
  };
  return { coincide, fragmento, terminos };
}

// ------------------------------------------------------------------ registro

export function registrarEstudio({ herramienta, moodle, resolverCurso, remoto = false }) {
  const cursosObjetivo = async (curso) => {
    const c = await resolverCurso(curso);
    return c ? [c] : moodle().cursos();
  };

  // ---------------- revisar_intento

  herramienta(
    "revisar_intento",
    "Revisa un intento YA TERMINADO de un cuestionario: cada pregunta con tu respuesta marcada, el puntaje y la retroalimentación que el profesor permita ver. Ideal para estudiar de tus errores. No abre ni modifica intentos.",
    {
      cuestionario: z.string().describe("Id o parte del nombre del cuestionario"),
      intento: z.number().int().optional().describe("Número de intento (por defecto el último terminado)"),
      curso: z.string().optional(),
    },
    async ({ cuestionario, intento, curso }) => {
      const m = moodle();
      const c = await resolverCurso(curso);
      const qs = await m.cuestionarios(c ? [c.id] : undefined);
      const n = Number(cuestionario);
      let hallados = qs.filter((q) => q.id === n || q.coursemodule === n);
      if (!hallados.length) hallados = qs.filter((q) => normalizar(q.name).includes(normalizar(cuestionario)));
      if (!hallados.length) throw new MoodleError(`No encontré el cuestionario "${cuestionario}". Usa cuestionarios para ver la lista.`);
      if (hallados.length > 1)
        throw new MoodleError(`"${cuestionario}" coincide con varios:\n${hallados.map((q) => `- [${q.id}] ${q.name} (${q.curso})`).join("\n")}`);
      const q = hallados[0];

      const { attempts = [] } = await m.llamar("mod_quiz_get_user_quiz_attempts", { quizid: q.id, status: "all" });
      const terminados = attempts.filter((a) => a.state === "finished").sort((a, b) => a.attempt - b.attempt);
      if (!terminados.length) {
        const enCurso = attempts.some((a) => a.state === "inprogress");
        return `No tienes intentos terminados en "${q.name}".${enCurso ? " Tienes un intento EN CURSO: solo se pueden revisar intentos terminados." : ""}`;
      }
      const a = intento ? terminados.find((x) => x.attempt === intento) : terminados.at(-1);
      if (!a) return `No existe el intento ${intento}. Intentos terminados: ${terminados.map((x) => x.attempt).join(", ")}.`;

      let rv;
      try {
        rv = await m.llamar("mod_quiz_get_attempt_review", { attemptid: a.id, page: -1 });
      } catch (e) {
        return `El profesor todavía no permite revisar este intento (${e.message}). Suele habilitarse cuando cierra el cuestionario.`;
      }
      const opciones = await m.llamar("mod_quiz_get_combined_review_options", { quizid: q.id }).catch(() => null);
      const ver = Object.fromEntries((opciones?.someoptions ?? []).map((o) => [o.name, o.value]));
      const ocultos = [
        ver.rightanswer === 0 && "las respuestas correctas",
        ver.feedback === 0 && "la retroalimentación por pregunta",
        ver.generalfeedback === 0 && "la retroalimentación general",
      ].filter(Boolean);

      const partes = [
        `# Revisión: ${q.name}`,
        `${q.curso} · intento ${a.attempt} de ${terminados.length} terminado(s) · ${fecha(a.timefinish)}`,
        `Nota: ${rv.grade ?? "—"}${q.grade ? ` / ${q.grade}` : ""}${a.sumgrades != null && q.sumgrades ? ` (${+a.sumgrades.toFixed(2)} de ${q.sumgrades} puntos)` : ""}`,
        ocultos.length ? `ℹ El profesor oculta ${ocultos.join(", ")}: Moodle no las muestra, pero puedes pedirle al asistente que te explique cada pregunta.` : "",
      ];
      for (const pq of rv.questions ?? []) {
        const { enunciado, respuesta, retro } = parsearPregunta(pq.html);
        partes.push(
          "",
          `## Pregunta ${pq.number ?? pq.slot} · ${pq.type}${pq.maxmark ? ` · ${pq.mark ?? "—"} / ${pq.maxmark}` : ""} · ${pq.status ?? ""}`,
          enunciado,
          respuesta ? `\nTu respuesta:\n${respuesta}` : "",
          retro ? `\nRetroalimentación:\n${retro}` : "",
        );
      }
      return recortar(partes.filter((x) => x !== "").join("\n"));
    },
  );

  // ---------------- ver_actividad

  herramienta(
    "ver_actividad",
    "Lee una actividad o recurso del curso por su id de módulo (el de la URL ...view.php?id=) o por nombre: páginas, libros (todos o un capítulo), carpetas, enlaces, etiquetas y archivos.",
    {
      actividad: z.string().describe("Id de módulo o parte del nombre"),
      curso: z.string().optional(),
      capitulo: z.string().optional().describe("Solo libros: número o parte del título del capítulo"),
    },
    async ({ actividad, curso, capitulo }) => {
      const m = moodle();
      const mods = await modulosDe(m, await cursosObjetivo(curso));
      const n = Number(actividad);
      let hallados = Number.isInteger(n) ? mods.filter((x) => x.id === n) : [];
      if (!hallados.length) hallados = mods.filter((x) => normalizar(x.name).includes(normalizar(actividad)) && x.uservisible !== false);
      if (!hallados.length) throw new MoodleError(`No encontré la actividad "${actividad}". Usa ver_curso para ver los ids.`);
      if (hallados.length > 1)
        throw new MoodleError(
          `"${actividad}" coincide con varias:\n${hallados.slice(0, 15).map((x) => `- [${x.modname} · id ${x.id}] ${x.name} (${x.curso.fullname})`).join("\n")}`,
        );
      const mod = hallados[0];
      const archivos = (mod.contents ?? []).filter((f) => f.type === "file");
      const cab = [`# ${mod.name}`, `${mod.curso.fullname} · ${mod.seccion} · tipo: ${mod.modname}`, mod.url ? `URL: ${mod.url}` : ""];
      if (mod.description) cab.push("", htmlATexto(mod.description));

      switch (mod.modname) {
        case "page": {
          const idx = archivos.find((f) => f.filename === "index.html");
          const txt = idx ? await textoDeArchivo(m, idx) : "";
          const extra = archivos.filter((f) => f !== idx);
          return recortar([...cab, "", txt || "(página vacía)", ...(extra.length ? ["", "Archivos de la página:", ...extra.map((f) => `- ${f.filename} → ${f.fileurl}`)] : [])].join("\n"));
        }
        case "book": {
          let capitulos = [];
          try {
            capitulos = JSON.parse((mod.contents ?? []).find((f) => f.type === "content" && f.filename === "structure")?.content ?? "[]");
          } catch {}
          const lista = capitulos.flatMap((c) => [c, ...(c.subitems ?? [])]);
          const htmls = archivos.filter((f) => f.filename === "index.html");
          const textoCap = async (cap) => {
            const f = htmls.find((h) => h.filepath === `/${cap.href.split("/")[0]}/`) ?? htmls.find((h) => h.filepath?.includes(`/${cap.href.split("/")[0]}/`));
            return f ? textoDeArchivo(m, f) : "";
          };
          if (capitulo) {
            const k = Number(capitulo);
            const cap = Number.isInteger(k) ? lista[k - 1] : lista.find((c) => normalizar(c.title).includes(normalizar(capitulo)));
            if (!cap) return [...cab, "", "Capítulos:", ...lista.map((c, i) => `${i + 1}. ${c.title}`)].join("\n");
            return recortar([...cab, "", `## ${cap.title}`, await textoCap(cap)].join("\n"));
          }
          const partes = [...cab, "", `Capítulos (${lista.length}):`, ...lista.map((c, i) => `${i + 1}. ${c.title}`)];
          for (const cap of lista) {
            partes.push("", `## ${cap.title}`, await textoCap(cap));
            if (partes.join("\n").length > MAX_TEXTO) break;
          }
          return recortar(partes.join("\n"));
        }
        case "folder":
          return [...cab, "", `Archivos (${archivos.length}) — usa leer_archivo o descargar_materiales:`, ...archivos.map((f) => `- ${(f.filepath ?? "/").replace(/^\/$/, "")}${f.filename} (${Math.ceil((f.filesize ?? 0) / 1024)} KB) → ${f.fileurl}`)].join("\n");
        case "url": {
          const enlace = (mod.contents ?? []).find((f) => f.type === "url")?.fileurl;
          return [...cab, "", `Enlace externo: ${enlace ?? "(no disponible)"}`, "(Es un sitio fuera de Moodle: este MCP no lo abre.)"].join("\n");
        }
        case "label":
          return cab.join("\n") || "(etiqueta vacía)";
        case "resource":
          return [...cab, "", "Archivos — usa leer_archivo con la URL para leer su contenido:", ...archivos.map((f) => `- ${f.filename} (${f.mimetype ?? "?"}) → ${f.fileurl}`)].join("\n");
        case "assign":
          return [...cab, "", `Es una tarea: usa ver_tarea con "${mod.id}".`].join("\n");
        case "quiz":
          return [...cab, "", "Es un cuestionario: usa cuestionarios o revisar_intento."].join("\n");
        case "forum":
          return [...cab, "", "Es un foro: usa anuncios (con incluir_foros_generales) o ver_discusion."].join("\n");
        default:
          return [...cab, ...(archivos.length ? ["", "Archivos:", ...archivos.map((f) => `- ${f.filename} → ${f.fileurl}`)] : []), "", `(Tipo "${mod.modname}": solo se muestra la descripción.)`].join("\n");
      }
    },
  );

  // ---------------- novedades

  const TIPOS_CAMBIO = {
    configuration: "se modificó",
    fileslastmodified: "archivos nuevos o actualizados",
    introfiles: "archivos de la descripción",
    introattachmentfiles: "adjuntos nuevos o actualizados",
    submissions: "tu entrega cambió",
    grades: "calificación nueva o actualizada",
    contentfiles: "archivos actualizados",
    gradeitems: "ítem de calificación",
    outcomes: "resultados",
    comments: "comentarios nuevos",
    discussions: "discusiones nuevas",
    posts: "mensajes nuevos",
    ratings: "valoraciones",
    attempts: "intentos",
    entries: "entradas nuevas",
    chapters: "capítulos nuevos o actualizados",
  };

  herramienta(
    "novedades",
    "¿Qué cambió en Moodle desde una fecha? Materiales nuevos o actualizados, tareas modificadas, notas publicadas, foros con mensajes nuevos y notificaciones, agrupado por curso.",
    {
      horas: z.number().int().min(1).max(24 * 60).default(24).describe("Mirar hacia atrás N horas (24 = desde ayer, 168 = una semana)"),
      curso: z.string().optional(),
    },
    async ({ horas = 24, curso }) => {
      const m = moodle();
      const desde = Math.floor(Date.now() / 1000) - horas * 3600;
      const cursos = await cursosObjetivo(curso);
      const [porCurso, notifs] = await Promise.all([
        Promise.all(
          cursos.map(async (c) => {
            const [up, secciones] = await Promise.all([
              m.llamar("core_course_get_updates_since", { courseid: c.id, since: desde }).catch((e) => ({ error: e.message })),
              m.contenidosCurso(c.id),
            ]);
            const mods = new Map(secciones.flatMap((s) => s.modules.map((x) => [x.id, { ...x, seccion: s.name }])));
            return { c, up, mods };
          }),
        ),
        m.notificaciones(30).catch(() => ({ notifications: [] })),
      ]);
      const partes = [`# Novedades desde ${fecha(desde)} (${hace(desde)})`];
      let total = 0;
      for (const { c, up, mods } of porCurso) {
        if (up.error) {
          partes.push("", `## ${c.fullname}`, `(no se pudo consultar: ${up.error})`);
          continue;
        }
        const filas = (up.instances ?? [])
          .filter((i) => i.contextlevel === "module")
          .map((i) => {
            const mod = mods.get(i.id);
            if (!mod || mod.uservisible === false) return null;
            const cambios = [...new Set(i.updates.map((u) => TIPOS_CAMBIO[u.name] ?? u.name))].join(", ");
            return `- [${mod.modname} · id ${mod.id}] ${mod.name} — ${cambios}`;
          })
          .filter(Boolean);
        if (!filas.length) continue;
        total += filas.length;
        partes.push("", `## ${c.fullname} (${filas.length})`, ...filas);
      }
      const nuevas = notifs.notifications.filter((n) => n.timecreated >= desde && !/inicio de sesi[oó]n|new sign-?in/i.test(n.subject));
      if (nuevas.length) partes.push("", `## Notificaciones (${nuevas.length})`, ...nuevas.map((n) => `- ${n.subject} (${hace(n.timecreated)})`));
      if (!total && !nuevas.length) return `No hubo cambios en las últimas ${horas} h.`;
      partes.push("", "Usa ver_actividad, ver_tarea o leer_archivo con el id para ver el detalle.");
      return partes.join("\n");
    },
  );

  // ---------------- descargar_materiales (en remoto devuelve enlaces temporales en vez de guardar en disco)

  herramienta(
    "descargar_materiales",
    remoto
      ? "Descarga los archivos de un curso (o de una sección): devuelve un enlace a un ZIP con todo y enlaces a cada archivo, para abrirlos desde el celular o el navegador. Enlaces temporales de un solo uso. No modifica Moodle."
      : "Descarga los archivos de un curso (o de una sección) a tu computadora, organizados en Descargas/moodle-student-bridge/<curso>/<sección>/. No vuelve a bajar lo que ya tienes. No modifica Moodle.",
    {
      curso: z.string().describe("Id o parte del nombre del curso"),
      seccion: z.string().optional().describe("Parte del nombre de la sección (opcional)"),
      tipos: z.array(z.string()).optional().describe('Extensiones a incluir, ej. ["pdf","pptx"] (opcional: todas)'),
      solo_listar: z.boolean().default(false).describe("Solo mostrar qué se descargaría"),
    },
    async ({ curso, seccion, tipos, solo_listar = false }) => {
      const m = moodle();
      const c = await resolverCurso(curso);
      if (!c) throw new MoodleError("Indica el curso.");
      const base = resolve(process.env.MOODLE_DESCARGAS || join(homedir(), "Downloads", "moodle-student-bridge"));
      const exts = tipos?.length ? new Set(tipos.map((t) => `.${t.replace(/^\./, "").toLowerCase()}`)) : null;
      const q = seccion ? normalizar(seccion) : null;

      const secciones = await m.contenidosCurso(c.id);
      const archivos = [];
      secciones.forEach((s, i) => {
        if (q && !normalizar(s.name).includes(q)) return;
        for (const mod of s.modules) {
          if (mod.uservisible === false || !["resource", "folder"].includes(mod.modname)) continue;
          for (const f of mod.contents ?? []) {
            if (f.type !== "file" || (exts && !exts.has(extname(f.filename).toLowerCase()))) continue;
            const sub = (f.filepath ?? "/").split("/").filter(Boolean).map((p) => nombreSeguro(p));
            const dest = resolve(base, nombreSeguro(c.shortname || c.fullname, 60), nombreSeguro(`${String(i).padStart(2, "0")} ${s.name || "General"}`, 80), ...(mod.modname === "folder" ? [nombreSeguro(mod.name, 80), ...sub] : sub), nombreSeguro(f.filename));
            if (!dentroDe(dest, base)) continue; // nunca fuera de la carpeta de descargas
            archivos.push({ ...f, dest });
          }
        }
      });
      if (!archivos.length) return "No hay archivos que descargar con esos filtros.";
      const MAX_ARCHIVOS = 200;
      const MAX_BYTES = 500 * 1048576;
      const totalBytes = archivos.reduce((s, f) => s + (f.filesize ?? 0), 0);
      const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;

      // Modo remoto: en vez de escribir en el disco del servidor, enlaces temporales para el celular.
      if (remoto && !solo_listar) {
        const MAX_ZIP = 150 * 1048576;
        if (totalBytes > MAX_ZIP) return `Son ${mb(totalBytes)}: supera el máximo de ${mb(MAX_ZIP)} por ZIP. Filtra por sección o por tipos.`;
        const rel = (f) => f.dest.slice(base.length + 1).split(sep).join("/");
        const zipNombre = `${nombreSeguro(c.shortname || c.fullname, 60)}${seccion ? `-${nombreSeguro(seccion, 40)}` : ""}.zip`;
        const zip = enlaces.descarga(
          async () => {
            const entradas = {};
            for (const f of archivos) entradas[rel(f)] = new Uint8Array(await m.bajar(f.fileurl));
            return { nombre: zipNombre, tipo: "application/zip", datos: Buffer.from(zipSync(entradas, { level: 0 })) };
          },
          { nombre: zipNombre },
        );
        const sueltos = archivos.slice(0, 25).map((f) => {
          const l = enlaces.descarga(async () => ({ nombre: f.filename, tipo: f.mimetype, datos: await m.bajar(f.fileurl) }), { nombre: f.filename });
          return `- [${f.filename}](${l.url}) (${mb(f.filesize ?? 0)})`;
        });
        return [
          `# ${c.fullname}${seccion ? ` · ${seccion}` : ""}: ${archivos.length} archivos (${mb(totalBytes)})`,
          "",
          `📦 [Descargar todo en un ZIP](${zip.url})`,
          "",
          ...sueltos,
          archivos.length > 25 ? `… y ${archivos.length - 25} más (incluidos en el ZIP).` : "",
          "",
          "Enlaces temporales de un solo uso, válidos 15 minutos. Muéstraselos al usuario tal cual (son privados: no los compartas).",
        ]
          .filter((x) => x !== "")
          .join("\n");
      }

      if (solo_listar)
        return [`Se descargarían ${archivos.length} archivos (${mb(totalBytes)}) en:`, base, "", ...archivos.slice(0, 80).map((f) => `- ${f.dest.slice(base.length + 1)} (${mb(f.filesize ?? 0)})`)].join("\n");
      if (archivos.length > MAX_ARCHIVOS || totalBytes > MAX_BYTES)
        return `Son ${archivos.length} archivos (${mb(totalBytes)}): supera el límite de ${MAX_ARCHIVOS} archivos / ${mb(MAX_BYTES)} por vez. Filtra por sección o por tipos.`;

      let bajados = 0;
      let omitidos = 0;
      let bytes = 0;
      const errores = [];
      for (const f of archivos) {
        try {
          const previo = await stat(f.dest).catch(() => null);
          if (previo && previo.size === f.filesize && (!f.timemodified || previo.mtimeMs / 1000 >= f.timemodified)) {
            omitidos++;
            continue;
          }
          const datos = await m.bajar(f.fileurl);
          await mkdir(resolve(f.dest, ".."), { recursive: true });
          await writeFile(f.dest, datos);
          bajados++;
          bytes += datos.length;
        } catch (e) {
          errores.push(`${f.filename}: ${e.message}`);
        }
      }
      return [
        `✔ ${c.fullname}: ${bajados} descargados (${mb(bytes)}), ${omitidos} ya estaban al día${errores.length ? `, ${errores.length} con error` : ""}.`,
        `Carpeta: ${resolve(base, nombreSeguro(c.shortname || c.fullname, 60))}`,
        ...errores.slice(0, 10).map((e) => `- ⚠ ${e}`),
      ].join("\n");
    },
  );

  // ---------------- buscar

  const cacheTextos = new Map();

  herramienta(
    "buscar",
    "Busca un tema en un curso: nombres y descripciones de secciones y actividades, nombres de archivos y foros. Con en_archivos=true también busca DENTRO de los PDF, Word y PowerPoint (más lento).",
    {
      curso: z.string().describe("Id o parte del nombre del curso"),
      consulta: z.string().min(2).describe("Palabras a buscar"),
      en_archivos: z.boolean().default(false).describe("Buscar también dentro del contenido de los archivos (hasta 25)"),
    },
    async ({ curso, consulta, en_archivos = false }) => {
      const m = moodle();
      const c = await resolverCurso(curso);
      if (!c) throw new MoodleError("Indica el curso.");
      const { coincide, fragmento } = crearBuscador(consulta);
      const hits = [];
      const agregar = (p, t) => p && hits.push({ p, t });
      const secciones = await m.contenidosCurso(c.id);
      for (const s of secciones) {
        const resumenS = htmlATexto(s.summary ?? "");
        agregar(coincide(`${s.name} ${resumenS}`), `- [sección] ${s.name}${resumenS ? `: ${fragmento(resumenS)}` : ""}`);
        for (const mod of s.modules) {
          if (mod.uservisible === false) continue;
          const desc = htmlATexto(mod.description ?? "");
          agregar(coincide(`${mod.name} ${desc}`), `- [${mod.modname} · id ${mod.id}] ${mod.name} (${s.name})${desc ? `\n  ${fragmento(desc)}` : ""}`);
          for (const f of mod.contents ?? []) if (f.type === "file" && f.filename !== "index.html") agregar(coincide(f.filename), `- [archivo] ${f.filename} en "${mod.name}" → ${f.fileurl}`);
        }
      }
      const foros = await m.foros([c.id]).catch(() => []);
      const discusiones = foros.length ? await m.discusiones(foros, { desde: 0, porForo: 25 }).catch(() => []) : [];
      for (const d of discusiones) {
        const cuerpo = htmlATexto(d.message ?? "");
        agregar(coincide(`${d.name} ${cuerpo}`), `- [foro · discusión ${d.discussion}] ${d.name} (${d.foro})\n  ${fragmento(cuerpo)}`);
      }
      let leidos = 0;
      if (en_archivos) {
        const candidatos = secciones
          .flatMap((s) => s.modules.filter((x) => x.uservisible !== false).flatMap((mod) => (mod.contents ?? []).filter((f) => f.type === "file" && /\.(pdf|docx|pptx|xlsx|txt|html?)$/i.test(f.filename) && f.filename !== "index.html").map((f) => ({ f, mod }))))
          .filter(({ f }, i, arr) => arr.findIndex((x) => x.f.fileurl === f.fileurl) === i)
          .slice(0, 25);
        for (const { f, mod } of candidatos) {
          try {
            let txt = cacheTextos.get(f.fileurl);
            if (txt === undefined) {
              txt = (await textoDeArchivo(m, f)) ?? "";
              cacheTextos.set(f.fileurl, txt);
            }
            leidos++;
            if (txt) agregar(coincide(txt), `- [dentro de ${f.filename}] en "${mod.name}"\n  ${fragmento(txt)}\n  → ${f.fileurl}`);
          } catch {}
        }
      }
      if (!hits.length) return `No encontré "${consulta}" en ${c.fullname}${en_archivos ? ` (revisé ${leidos} archivos por dentro)` : ". Prueba con en_archivos=true para buscar dentro de los PDF y documentos"}.`;
      return recortar([`# "${consulta}" en ${c.fullname}: ${hits.length} resultados${en_archivos ? ` (revisé ${leidos} archivos por dentro)` : ""}`, ...hits.sort((a, b) => b.p - a.p).slice(0, 40).map((h) => (h.p === 2 ? h.t.replace(/^- /, "- ★ ") : h.t))].join("\n"));
    },
  );
}
