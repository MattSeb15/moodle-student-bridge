// Asistencia (plugin mod_attendance). Moodle no expone sus funciones al servicio móvil, pero la app
// oficial la muestra con tool_mobile_get_content (pantallas móviles del plugin). Usamos lo mismo:
//  - mobile_view_activity        → estadísticas y sesiones abiertas para marcar (lectura)
//  - mobile_user_form            → estados disponibles para marcar (lectura)
//  - mobile_view_activity+status → marca la asistencia (escritura, con confirmación)

import { z } from "zod";
import { MoodleError, fecha, htmlATexto, normalizar } from "./moodle.js";

const ETIQUETAS = {
  sessionscompleted: "Sesiones registradas",
  pointssessionscompleted: "Puntos en sesiones registradas",
  percentagesessionscompleted: "Porcentaje en sesiones registradas",
  sessionstotal: "Sesiones totales",
  pointsallsessions: "Puntos sobre todas las sesiones",
  percentageallsessions: "Porcentaje sobre todas las sesiones",
  maxpossiblepoints: "Máximo de puntos posible",
  maxpossiblepercentage: "Máximo porcentaje posible",
};

const decodificar = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export const numero = (s) => {
  const n = parseFloat(String(s ?? "").replace("%", "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const fraccion = (s) => {
  const m = String(s ?? "").match(/([\d.,]+)\s*\/\s*([\d.,]+)/);
  return m ? { valor: numero(m[1]), max: numero(m[2]) } : null;
};

/** Pantalla móvil de una asistencia → { descripcion, sesiones abiertas para marcar, estadísticas }. */
export function parsearVistaAsistencia(html = "") {
  const h = html.replace(/\s+/g, " ");
  const descripcion = htmlATexto(decodificar(h.match(/description="([^"]*)"/)?.[1] ?? ""));
  const sesiones = [...h.matchAll(/<h2>([^<]*)<\/h2>[\s\S]*?method="mobile_user_form" \[args\]="\{([^}]*)\}"/g)].map((m) => ({
    cuando: m[1].trim(),
    sessid: Number(m[2].match(/sessid:\s*(\d+)/)?.[1]),
  }));
  const stats = {};
  for (const m of h.matchAll(/'plugin\.mod_attendance\.([a-z]+)' \| translate \}\}\s*<\/ion-col>\s*<ion-col[^>]*>\s*([^<]*?)\s*<\/ion-col>/g)) stats[m[1]] = m[2].trim();
  return { descripcion, sesiones, stats };
}

/** Formulario de marcado → estados posibles y si pide contraseña de la sesión. */
export function parsearFormularioAsistencia(html = "") {
  const h = html.replace(/\s+/g, " ");
  const estados = [...h.matchAll(/<ion-label>([^<]+)<\/ion-label>\s*<ion-radio[^>]*value="(\d+)"/g)].map((m) => ({ id: Number(m[2]), nombre: m[1].trim() }));
  const requiereClave = /name="studentpass"|\[\(ngModel\)\]="studentpass"/.test(h);
  const aviso = /<ion-radio/.test(h) ? "" : htmlATexto(h.replace(/<core-course-module-description[\s\S]*?<\/core-course-module-description>/, ""));
  return { estados, requiereClave, aviso };
}

/**
 * Situación frente a un umbral (p. ej. 70 %). Usa los puntos que da Moodle: cada falta resta los
 * puntos de una sesión (se asume que una falta vale 0 puntos).
 */
export function evaluarAsistencia(stats, umbral = asistenciaMinima()) {
  const registradas = numero(stats.sessionscompleted) ?? 0;
  const total = numero(stats.sessionstotal) ?? registradas;
  const pts = fraccion(stats.pointssessionscompleted);
  const maxPosible = fraccion(stats.maxpossiblepoints);
  const actual = numero(stats.percentagesessionscompleted);
  const maxPct = numero(stats.maxpossiblepercentage);
  const restantes = Math.max(0, total - registradas);
  const porSesion = pts && registradas ? pts.max / registradas : maxPosible && total ? maxPosible.max / total : null;
  let faltasPermitidas = null;
  if (maxPosible && porSesion) faltasPermitidas = Math.max(-1, Math.floor((maxPosible.valor - (umbral / 100) * maxPosible.max) / porSesion + 1e-9));
  let estado;
  if (!total) estado = "vacia";
  else if (maxPct != null && maxPct < umbral) estado = "perdida";
  else if (actual != null && actual < umbral) estado = "riesgo";
  else if (faltasPermitidas != null && faltasPermitidas <= 1 && restantes > 0) estado = "justo";
  else estado = "ok";
  return { registradas, total, restantes, actual, maxPct, faltasPermitidas: faltasPermitidas == null ? null : Math.min(faltasPermitidas, restantes), estado };
}

/** Asistencia mínima exigida (MOODLE_ASISTENCIA_MINIMA, 70 % por defecto; 0 = la institución no exige mínimo). */
export function asistenciaMinima() {
  const v = process.env.MOODLE_ASISTENCIA_MINIMA;
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) && n >= 0 && n <= 100 ? n : 70;
}

/**
 * Total de una materia: promedio simple de los porcentajes de sus asistencias (p. ej. primer y segundo
 * parcial). Con una sola asistencia, el total es esa misma.
 */
export function totalAsistencia(actividades, umbral) {
  const con = actividades.filter((a) => a.porcentaje != null);
  if (!con.length) return null;
  const prom = (k) => Math.round((con.reduce((s, a) => s + (a[k] ?? a.porcentaje), 0) / con.length) * 10) / 10;
  const porcentaje = prom("porcentaje");
  const maximo = prom("maximo");
  const estado = !umbral ? "sinminimo" : porcentaje >= umbral ? "pasa" : maximo >= umbral ? "riesgo" : "perdida";
  return { porcentaje, maximo, partes: con.length, estado };
}

const ICONO = { ok: "✅", justo: "🟡", riesgo: "⚠", perdida: "⛔" };

// ------------------------------------------------------------------ registro

export function registrarAsistencia({ herramienta, moodle, resolverCurso, confirmaciones, escritura }) {
  async function actividades(curso) {
    const m = moodle();
    const c = await resolverCurso(curso);
    const cursos = c ? [c] : await m.cursos();
    const lista = [];
    for (const cu of cursos)
      for (const s of await m.contenidosCurso(cu.id))
        for (const mod of s.modules) if (mod.modname === "attendance" && mod.uservisible !== false) lista.push({ ...mod, curso: cu });
    return lista;
  }

  async function vista(mod) {
    const { userid } = await moodle().sitio();
    const r = await moodle().contenidoMovil("mod_attendance", "mobile_view_activity", { cmid: mod.id, courseid: mod.curso.id, userid });
    return parsearVistaAsistencia(r.templates?.[0]?.html ?? "");
  }

  herramienta(
    "asistencia",
    "Tu asistencia en cada materia y parcial: porcentaje, sesiones registradas/totales, máximo alcanzable y cuántas faltas más puedes tener sin bajar del mínimo exigido (70 % por defecto, configurable). También avisa si hay una sesión abierta para marcar ahora.",
    {
      curso: z.string().optional(),
      umbral: z.number().min(0).max(100).optional().describe("Porcentaje mínimo de asistencia exigido (por defecto el configurado, 70 %; 0 si la institución no exige mínimo)"),
    },
    async ({ curso, umbral = asistenciaMinima() }) => {
      const mods = await actividades(curso);
      const url = (mod) => `${moodle().url}/mod/attendance/view.php?id=${mod.id}`;
      const datos = { umbral, abiertas: [], materias: [] };
      if (!mods.length) return { texto: "No encontré actividades de asistencia en tus cursos: tu institución puede no registrarla en Moodle.", datos };
      const vistas = await Promise.all(mods.map((mod) => vista(mod).then((v) => ({ mod, v })).catch((e) => ({ mod, error: e.message }))));
      const partes = [umbral ? `# Asistencia (mínimo ${umbral} %)` : "# Asistencia (tu institución no exige un mínimo)"];
      const abiertas = [];
      const porCurso = new Map();
      for (const x of vistas) {
        if (!porCurso.has(x.mod.curso.id)) porCurso.set(x.mod.curso.id, []);
        porCurso.get(x.mod.curso.id).push(x);
      }
      const alertas = [];
      for (const lista of porCurso.values()) {
        partes.push("", `## ${lista[0].mod.curso.fullname}`);
        const materia = { curso: lista[0].mod.curso.fullname, actividades: [] };
        datos.materias.push(materia);
        for (const { mod, v, error } of lista) {
          const act = { nombre: mod.name, url: url(mod), estado: "vacia", mensaje: null };
          materia.actividades.push(act);
          if (error) {
            partes.push(`- ${mod.name}: (no se pudo leer: ${error})`);
            act.estado = "error";
            act.mensaje = `No se pudo leer: ${error}`;
            continue;
          }
          for (const s of v.sesiones) {
            abiertas.push(`- ${mod.curso.fullname} · ${mod.name} · ${s.cuando} (sesión ${s.sessid})`);
            datos.abiertas.push({ curso: mod.curso.fullname, actividad: mod.name, cuando: s.cuando, url: url(mod) });
          }
          if (!Object.keys(v.stats).length) {
            partes.push(`- ${mod.name}: sin sesiones registradas todavía`);
            act.mensaje = "Sin sesiones registradas todavía";
            continue;
          }
          const e = evaluarAsistencia(v.stats, umbral);
          if (e.estado === "vacia") {
            partes.push(`- ${mod.name}: todavía no tiene sesiones`);
            act.mensaje = "Todavía no tiene sesiones";
            continue;
          }
          if (!umbral) e.estado = "ok";
          const faltas = !umbral
            ? ""
            : e.estado === "perdida"
              ? "ya no se puede llegar al umbral aunque asistas a todo"
              : e.faltasPermitidas == null
                ? ""
                : e.restantes === 0
                  ? "no quedan sesiones"
                  : e.faltasPermitidas < 0
                    ? "no puedes faltar más"
                    : `puedes faltar a ${e.faltasPermitidas} de las ${e.restantes} sesiones que quedan`;
          partes.push(
            `- ${ICONO[e.estado]} **${mod.name}**: ${v.stats.percentagesessionscompleted ?? "—"} en ${e.registradas} sesiones registradas (de ${e.total}) · máximo posible ${v.stats.maxpossiblepercentage ?? "—"}${faltas ? ` · ${faltas}` : ""}`,
          );
          Object.assign(act, {
            estado: e.estado,
            porcentaje: e.actual,
            maximo: e.maxPct,
            registradas: e.registradas,
            total: e.total,
            restantes: e.restantes,
            faltasPermitidas: e.faltasPermitidas,
            mensaje: faltas || null,
          });
          if (["riesgo", "perdida", "justo"].includes(e.estado)) alertas.push(`${ICONO[e.estado]} ${mod.curso.fullname} · ${mod.name}: ${faltas || `${v.stats.percentagesessionscompleted} (< ${umbral} %)`}`);
        }
      }
      for (const m of datos.materias) {
        m.total = totalAsistencia(m.actividades, umbral);
        if (m.total && m.actividades.length > 1) {
          const i = partes.indexOf(`## ${m.curso}`);
          const lin = `  **Total (promedio de ${m.total.partes}): ${String(m.total.porcentaje).replace(".", ",")} %**${
            m.total.estado === "pasa" ? " ✅ cumple el mínimo" : m.total.estado === "riesgo" ? " ⚠ por debajo del mínimo (aún alcanzable)" : m.total.estado === "perdida" ? " ⛔ ya no alcanza el mínimo" : ""
          }`;
          let j = i + 1;
          while (j < partes.length && partes[j].startsWith("- ")) j++;
          partes.splice(j, 0, lin);
        }
      }
      if (abiertas.length)
        partes.splice(1, 0, "", `## 📍 Puedes marcar asistencia ahora (${abiertas.length})`, ...abiertas, escritura ? "Usa preparar_asistencia para marcarla." : "Márcala en Moodle o activa el modo escritura para hacerlo desde aquí.");
      if (alertas.length) partes.push("", "## Atención", ...alertas);
      partes.push(
        "",
        "Notas: \"máximo posible\" supone que asistes a todas las sesiones que quedan; las faltas se calculan suponiendo que valen 0 puntos. " +
          "Moodle no expone el detalle sesión por sesión a la app (los \"?\" de la web); para justificar una ausencia futura escríbele al profesor.",
      );
      return { texto: partes.join("\n"), datos };
    },
    { ui: "asistencia" },
  );

  if (!escritura || !confirmaciones) return;

  herramienta(
    "preparar_asistencia",
    "PASO 1 de 2 para marcar tu asistencia en una sesión que está abierta AHORA. Solo comprueba (no marca nada): muestra la sesión y los estados posibles, y devuelve un código para `confirmar`.",
    {
      curso: z.string().optional().describe("Curso (opcional si solo hay una sesión abierta)"),
      estado: z.string().default("Presente").describe("Estado a marcar tal como aparece en Moodle (por defecto Presente)"),
      clave: z.string().optional().describe("Contraseña de la sesión, solo si el profesor la dio en clase"),
    },
    async ({ curso, estado = "Presente", clave }) => {
      const m = moodle();
      const mods = await actividades(curso);
      const abiertas = [];
      for (const mod of mods) {
        const v = await vista(mod).catch(() => null);
        for (const s of v?.sesiones ?? []) abiertas.push({ mod, s });
      }
      if (!abiertas.length) return `No hay ninguna sesión de asistencia abierta para marcar ahora${curso ? " en ese curso" : ""}. Suelen abrirse solo durante el horario de clase.`;
      if (abiertas.length > 1)
        return `Hay ${abiertas.length} sesiones abiertas; indica el curso:\n${abiertas.map(({ mod, s }) => `- ${mod.curso.fullname} · ${mod.name} · ${s.cuando}`).join("\n")}`;
      const { mod, s } = abiertas[0];
      const r = await m.contenidoMovil("mod_attendance", "mobile_user_form", { cmid: mod.id, courseid: mod.curso.id, sessid: s.sessid });
      const f = parsearFormularioAsistencia(r.templates?.[0]?.html ?? "");
      if (!f.estados.length) return `⛔ Moodle no ofrece estados para marcar en esta sesión.${f.aviso ? `\n${f.aviso.slice(0, 300)}` : ""}`;
      const elegido = f.estados.find((x) => normalizar(x.nombre) === normalizar(estado)) ?? f.estados.find((x) => normalizar(x.nombre).includes(normalizar(estado)));
      if (!elegido) return `⛔ "${estado}" no es un estado válido aquí. Opciones: ${f.estados.map((x) => x.nombre).join(", ")}.`;
      if (f.requiereClave && !clave) return "⛔ Esta sesión pide una contraseña que da el profesor en clase. Vuelve a preparar con `clave`.";
      const codigo = confirmaciones.crear({ tipo: "asistencia", cmid: mod.id, courseid: mod.curso.id, sessid: s.sessid, statusid: elegido.id, estado: elegido.nombre, clave, nombre: `${mod.curso.fullname} · ${mod.name} · ${s.cuando}` });
      return [
        "# Marcar asistencia",
        `Curso: ${mod.curso.fullname}`,
        `Actividad: ${mod.name}`,
        `Sesión: ${s.cuando}`,
        `Se marcará: **${elegido.nombre}** (opciones: ${f.estados.map((x) => x.nombre).join(", ")})`,
        "",
        "⚠ Marca \"Presente\" solo si realmente estás en la clase: registrar una asistencia falsa puede ser una falta académica.",
        "Normalmente no se puede cambiar después; si te equivocas, avisa al profesor.",
        "",
        `Código de confirmación: ${codigo} (válido 10 min, un solo uso).`,
        "NO se ha marcado nada todavía. Muéstrale este resumen al usuario y llama a `confirmar` SOLO si lo aprueba explícitamente.",
      ].join("\n");
    },
  );
}

/** Ejecuta el marcado (lo llama `confirmar`). Revalida que la sesión siga abierta y verifica el resultado. */
export async function ejecutarAsistencia(m, acc) {
  const { userid } = await m.sitio();
  const antes = parsearVistaAsistencia((await m.contenidoMovil("mod_attendance", "mobile_view_activity", { cmid: acc.cmid, courseid: acc.courseid, userid })).templates?.[0]?.html ?? "");
  if (!antes.sesiones.some((s) => s.sessid === acc.sessid)) throw new MoodleError("Cancelado: la sesión ya no está abierta para marcar (terminó el horario o ya se registró).");
  const args = { cmid: acc.cmid, courseid: acc.courseid, sessid: acc.sessid, status: acc.statusid };
  if (acc.clave) args.studentpass = acc.clave;
  const r = await m.contenidoMovil("mod_attendance", "mobile_view_activity", args);
  const despues = parsearVistaAsistencia(r.templates?.[0]?.html ?? "");
  const sigueAbierta = despues.sesiones.some((s) => s.sessid === acc.sessid);
  const subio = (numero(despues.stats.sessionscompleted) ?? 0) > (numero(antes.stats.sessionscompleted) ?? 0);
  if (sigueAbierta && !subio) throw new MoodleError("Moodle no registró la asistencia (puede requerir estar en la red de la universidad o una contraseña distinta).");
  return {
    texto: `✔ Asistencia registrada: ${acc.estado} · ${acc.nombre}\nAhora: ${despues.stats.percentagesessionscompleted ?? "—"} en ${despues.stats.sessionscompleted ?? "?"} sesiones registradas.\nRegistrado el ${fecha(Math.floor(Date.now() / 1000))}.`,
    detalle: { sessid: acc.sessid, estado: acc.estado },
    enlace: `${m.url}/mod/attendance/view.php?id=${acc.cmid}`,
  };
}
