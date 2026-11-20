#!/usr/bin/env node
// Recordatorios push al celular con ntfy (https://ntfy.sh): gratis, sin cuenta.
//
// Pensado para ejecutarse cada hora (GitHub Actions, Programador de tareas de Windows, cron…).
// No guarda estado: avisa cuando una entrega cae dentro de la "ventana" de cada aviso.
// Ej. con RECORDAR_HORAS=24,3 y ejecución cada 60 min, avisa una vez ~24 h antes y otra ~3 h antes.
//
// Uso:
//   node src/recordar.js                 revisa y envía avisos
//   node src/recordar.js --resumen       envía el resumen del día (programarlo 1 vez al día)
//   node src/recordar.js --prueba        no envía nada: muestra lo que enviaría
//
// Variables: MOODLE_URL, MOODLE_TOKEN, NTFY_TOPIC (obligatorias)
//            NTFY_SERVER (por defecto https://ntfy.sh), NTFY_TOKEN (si tu servidor ntfy pide auth)
//            RECORDAR_HORAS (por defecto "24,3"), INTERVALO_MIN (por defecto 60)

import { Moodle, cargarEnv, faltan, fecha } from "./moodle.js";
import { nombreEvento, pendiente } from "./resumen.js";
import { limpiarSecretos } from "./seguridad.js";

/**
 * Qué avisos tocan en esta ejecución. Función pura (sin red) para poder probarla.
 * Un aviso de H horas se dispara si la entrega vence dentro de (H - intervalo, H].
 */
export function avisosPendientes(eventos, { ahora, horas, intervaloMin }) {
  const intervalo = intervaloMin * 60;
  const avisos = [];
  for (const e of eventos) {
    if (!pendiente(e)) continue;
    const restante = e.timesort - ahora;
    for (const h of horas) {
      if (restante <= h * 3600 && restante > h * 3600 - intervalo) {
        avisos.push({ evento: e, horas: h });
        break;
      }
    }
  }
  return avisos;
}

/** Notificaciones de Moodle nuevas desde la última ejecución que valen un push (notas, retroalimentación). */
export function notificacionesNuevas(notifs, { ahora, intervaloMin }) {
  const desde = ahora - intervaloMin * 60;
  return notifs.filter(
    (n) => n.timecreated > desde && !n.read && /calificaci|retroaliment|feedback|grade|calificad/i.test(`${n.subject} ${n.eventtype ?? ""} ${n.component ?? ""}`),
  );
}

/** Clases con asistencia que empiezan antes de la próxima ejecución (las ventanas de marcado son cortas). */
export function clasesPorEmpezar(eventos, { ahora, intervaloMin }) {
  const hasta = ahora + intervaloMin * 60;
  return eventos.filter((e) => (e.eventtype === "attendance" || e.modulename === "attendance") && e.timestart > ahora && e.timestart <= hasta);
}

// En GitHub Actions los registros de un repo público los puede ver cualquiera:
// ahí nunca se imprime el contenido de los avisos (nombres de tareas, cursos, notas).
const LOGS_PUBLICOS = process.env.GITHUB_ACTIONS === "true";

async function enviar({ titulo, mensaje, url, prioridad = 3, etiquetas = [] }, prueba) {
  if (prueba) {
    if (LOGS_PUBLICOS) console.log("[prueba] aviso generado (contenido oculto porque los registros de Actions pueden ser públicos)");
    else console.log(`[prueba] ${titulo}\n${mensaje}${url ? `\n→ ${url}` : ""}\n`);
    return;
  }
  const servidor = (process.env.NTFY_SERVER || "https://ntfy.sh").replace(/\/+$/, "");
  const headers = {
    // Las cabeceras HTTP solo admiten ASCII: ntfy acepta el título codificado en RFC 2047.
    Title: `=?UTF-8?B?${Buffer.from(titulo).toString("base64")}?=`,
    Priority: String(prioridad),
  };
  if (etiquetas.length) headers.Tags = etiquetas.join(",");
  if (url) headers.Click = url;
  if (process.env.NTFY_TOKEN) headers.Authorization = `Bearer ${process.env.NTFY_TOKEN}`;
  const res = await fetch(`${servidor}/${encodeURIComponent(process.env.NTFY_TOPIC)}`, { method: "POST", headers, body: mensaje });
  if (!res.ok) throw new Error(`ntfy respondió HTTP ${res.status}${LOGS_PUBLICOS ? "" : `: ${await res.text()}`}`);
}

async function main() {
  cargarEnv();
  const args = new Set(process.argv.slice(2));
  const prueba = args.has("--prueba");
  if (!prueba && !process.env.NTFY_TOPIC) {
    console.error("Falta NTFY_TOPIC. Elige un nombre de tema largo y difícil de adivinar (ej. moodle-ana-8f3k2q9z) y suscríbete a él en la app ntfy.");
    process.exit(1);
  }
  const m = new Moodle({ url: process.env.MOODLE_URL, token: process.env.MOODLE_TOKEN });
  const ahora = Math.floor(Date.now() / 1000);

  if (args.has("--resumen")) {
    const eventos = (await m.vencimientos({ adelante: 7 * 86400 })).filter(pendiente);
    const hoy = eventos.filter((e) => e.timesort - ahora < 36 * 3600);
    const lineas = eventos.map((e) => `${e.timesort - ahora < 36 * 3600 ? "🔴" : "•"} ${nombreEvento(e)} — ${faltan(e.timesort)}`);
    await enviar(
      {
        titulo: eventos.length ? `📚 ${eventos.length} entregas esta semana${hoy.length ? ` (${hoy.length} urgentes)` : ""}` : "📚 Nada pendiente esta semana",
        mensaje: lineas.join("\n") || "Disfruta el día 🎉",
        url: `${m.url}/my/`,
        prioridad: hoy.length ? 4 : 2,
        etiquetas: ["books"],
      },
      prueba,
    );
    return;
  }

  const horas = (process.env.RECORDAR_HORAS || "24,3").split(",").map(Number).filter((h) => h > 0).sort((a, b) => a - b);
  const intervaloMin = Number(process.env.INTERVALO_MIN || 60);
  const eventos = await m.vencimientos({ adelante: (Math.max(...horas) + 1) * 3600 });
  const avisos = avisosPendientes(eventos, { ahora, horas, intervaloMin });

  for (const { evento: e, horas: h } of avisos) {
    await enviar(
      {
        titulo: `⏰ ${nombreEvento(e)} — ${faltan(e.timesort)}`,
        mensaje: `${e.course?.fullname ?? ""}\nVence: ${fecha(e.timesort)}\n${e.action?.name ?? ""}`.trim(),
        url: e.url,
        prioridad: h <= 3 ? 5 : 4,
        etiquetas: [h <= 3 ? "rotating_light" : "alarm_clock"],
      },
      prueba,
    );
  }

  const notifs = (await m.notificaciones(20)).notifications;
  const nuevas = notificacionesNuevas(notifs, { ahora, intervaloMin });
  for (const n of nuevas) {
    await enviar({ titulo: `📝 ${n.subject}`, mensaje: n.smallmessage || n.subject, url: n.contexturl ?? undefined, etiquetas: ["memo"] }, prueba);
  }

  let clases = [];
  if (process.env.RECORDAR_ASISTENCIA !== "0") {
    const cursos = await m.cursos();
    const porId = new Map(cursos.map((c) => [c.id, c]));
    const r = await m.llamar("core_calendar_get_calendar_events", {
      events: { courseids: cursos.map((c) => c.id) },
      options: { userevents: 0, siteevents: 0, timestart: ahora, timeend: ahora + intervaloMin * 60 },
    });
    clases = clasesPorEmpezar(r.events ?? [], { ahora, intervaloMin });
    for (const e of clases) {
      const hora = new Date(e.timestart * 1000).toLocaleTimeString("es", { timeZone: process.env.MOODLE_TZ || undefined, hour: "2-digit", minute: "2-digit" });
      await enviar(
        {
          titulo: `📍 Clase a las ${hora}: marca tu asistencia`,
          mensaje: `${porId.get(e.courseid)?.fullname ?? ""}\n${e.name}${e.timeduration ? ` · ${Math.round(e.timeduration / 60)} min` : ""}`.trim(),
          url: `${m.url}/course/view.php?id=${e.courseid}`,
          prioridad: 4,
          etiquetas: ["round_pushpin"],
        },
        prueba,
      );
    }
  }

  console.log(`${new Date().toISOString()} · ${avisos.length} recordatorios, ${nuevas.length} notificaciones, ${clases.length} clases${prueba ? " (prueba)" : ""}`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  main().catch((e) => {
    console.error(limpiarSecretos(`Error: ${e.message}`, [process.env.MOODLE_TOKEN, process.env.NTFY_TOKEN, process.env.NTFY_TOPIC]));
    process.exit(1);
  });
}
