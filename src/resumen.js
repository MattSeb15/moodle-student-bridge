// Formateo compartido entre el servidor MCP (resumen_semanal) y los recordatorios push.

import { fecha, faltan, htmlATexto } from "./moodle.js";

/** "Sellos 2 is due" / "Vencimiento de Guía APE 6" → "Sellos 2" / "Guía APE 6" */
export function nombreEvento(e) {
  return e.name
    .replace(/\s+(is due|se debe entregar|vence|closes|cierra|opens|abre)$/i, "")
    .replace(/^(Vencimiento de|Cierre de|Apertura de|Due:?)\s+/i, "")
    .trim();
}

/** Enlace a la tarea en modo entrega (el estudiante sube el archivo en Moodle), o null si no es una tarea. */
export function enlaceEntregaEvento(e) {
  if (e.modulename !== "assign" || !/\/mod\/assign\/view\.php\?id=\d+/.test(e.url ?? "") || /action=/.test(e.url)) return null;
  return `${e.url}&action=editsubmission`;
}

export function formatearEvento(e) {
  const accion = e.action?.actionable ? ` · pendiente: ${e.action.name}` : "";
  const entregar = e.action?.actionable ? enlaceEntregaEvento(e) : null;
  return `- ${nombreEvento(e)}\n  Curso: ${e.course?.fullname ?? "?"} · Tipo: ${e.modulename ?? e.eventtype}\n  Vence: ${fecha(e.timesort)} (${faltan(e.timesort)})${accion}\n  ${e.url}${
    entregar ? `\n  📤 Entregar en Moodle: ${entregar}` : ""
  }`;
}

/** Datos de un evento para el widget de vencimientos. */
export function datosEvento(e) {
  const pend = pendiente(e);
  return {
    nombre: nombreEvento(e),
    curso: e.course?.fullname ?? "",
    tipo: TIPOS[e.modulename] ?? e.modulename ?? e.eventtype ?? "",
    vence: e.timesort,
    pendiente: pend,
    accion: e.action?.name ?? null,
    url: e.url ?? null,
    entregar: pend ? enlaceEntregaEvento(e) : null,
  };
}
const TIPOS = { assign: "Tarea", quiz: "Cuestionario", forum: "Foro", workshop: "Taller", lesson: "Lección", choice: "Consulta", attendance: "Asistencia" };

/** Un evento sigue "pendiente" si Moodle ofrece una acción (Agregar entrega, Intentar cuestionario…). */
export const pendiente = (e) => e.action?.actionable !== false && !!e.action;

/** Texto con lo importante de los próximos `dias`. Cada sección falla de forma independiente. */
export async function resumen(m, { dias = 7, conDatos = false } = {}) {
  const ahora = Math.floor(Date.now() / 1000);
  const seguro = (p) => p.catch((e) => ({ error: e.message }));

  const [eventos, notifs, anuncios] = await Promise.all([
    seguro(m.vencimientos({ adelante: dias * 86400, atras: 3 * 86400 })),
    seguro(m.notificaciones(30)),
    seguro(m.foros().then((fs) => m.discusiones(fs.filter((f) => f.type === "news"), { desde: ahora - 7 * 86400, porForo: 5 }))),
  ]);

  const s = [`# Resumen Moodle · ${fecha(ahora)}`];
  const datos = { fecha: ahora, dias, porEntregar: [], vencidas: [], anuncios: [], notificaciones: null, errores: {} };

  if (eventos.error) {
    s.push("", `## Entregas\n(error: ${eventos.error})`);
    datos.errores.entregas = eventos.error;
  } else {
    const vencidas = eventos.filter((e) => e.timesort < ahora && pendiente(e));
    const proximas = eventos.filter((e) => e.timesort >= ahora);
    const porHacer = proximas.filter(pendiente);
    const hechas = proximas.filter((e) => !pendiente(e));
    datos.porEntregar = porHacer.map(datosEvento);
    datos.vencidas = vencidas.map(datosEvento);
    s.push("", `## Por entregar (próximos ${dias} días): ${porHacer.length}`);
    s.push(porHacer.length ? porHacer.map(formatearEvento).join("\n") : "Nada pendiente. 🎉");
    if (vencidas.length) s.push("", `## ⚠ Vencidas sin entregar (últimos 3 días): ${vencidas.length}`, vencidas.map(formatearEvento).join("\n"));
    if (hechas.length) s.push("", `## Con fecha próxima pero sin acción pendiente`, hechas.map((e) => `- ${nombreEvento(e)} (${faltan(e.timesort)})`).join("\n"));
  }

  if (anuncios.error) {
    s.push("", `## Anuncios\n(error: ${anuncios.error})`);
    datos.errores.anuncios = anuncios.error;
  } else if (anuncios.length) {
    datos.anuncios = anuncios.map((d) => ({
      titulo: d.name,
      curso: d.curso,
      fecha: d.created,
      extracto: htmlATexto(d.message).replace(/\n+/g, " ").slice(0, 250),
      url: `${m.url}/mod/forum/discuss.php?d=${d.discussion}`,
    }));
    s.push("", `## Anuncios de profesores (últimos 7 días): ${anuncios.length}`);
    s.push(
      anuncios
        .map((d) => `- [discusión ${d.discussion}] ${d.name} — ${d.curso} (${fecha(d.created)})\n  ${htmlATexto(d.message).replace(/\n+/g, " ").slice(0, 250)}`)
        .join("\n"),
    );
  }

  if (notifs.error) {
    s.push("", `## Notificaciones\n(error: ${notifs.error})`);
    datos.errores.notificaciones = notifs.error;
  } else {
    const noLeidas = notifs.notifications.filter((n) => !n.read && !/inicio de sesi[oó]n|new sign-?in/i.test(n.subject));
    datos.notificaciones = { sinLeer: notifs.unreadcount, lista: noLeidas.slice(0, 10).map((n) => ({ asunto: n.subject, fecha: n.timecreated, url: n.contexturl || null })) };
    s.push("", `## Notificaciones sin leer: ${notifs.unreadcount}`);
    if (noLeidas.length) s.push(noLeidas.slice(0, 10).map((n) => `- ${n.subject} (${fecha(n.timecreated)})`).join("\n"));
    if (noLeidas.length > 10) s.push(`… y ${noLeidas.length - 10} más (usa notificaciones).`);
  }

  return conDatos ? { texto: s.join("\n"), datos } : s.join("\n");
}
