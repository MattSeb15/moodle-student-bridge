// Reglas de seguridad centralizadas (fáciles de auditar):
//  1. Qué funciones de Moodle se pueden llamar en cada modo (lista cerrada).
//  2. Qué archivos locales NUNCA se pueden subir a Moodle.
//  3. Limpieza del token en cualquier texto que salga hacia el cliente.

import { homedir } from "node:os";
import { basename, dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// ------------------------------------------------------------------ 1. funciones permitidas

/** Solo lectura. No incluye funciones view_* (marcan actividades como vistas/completadas). */
export const FUNCIONES_LECTURA = new Set([
  "core_webservice_get_site_info",
  "core_enrol_get_users_courses",
  "core_enrol_get_enrolled_users",
  "core_course_get_contents",
  "core_calendar_get_action_events_by_timesort",
  "mod_assign_get_assignments",
  "mod_assign_get_submission_status",
  "mod_quiz_get_quizzes_by_courses",
  "mod_quiz_get_user_quiz_attempts",
  "mod_quiz_get_user_best_grade",
  "mod_forum_get_forums_by_courses",
  "mod_forum_get_forum_discussions",
  "mod_forum_get_discussion_posts",
  "mod_forum_get_discussion_post",
  "mod_forum_can_add_discussion",
  "gradereport_user_get_grade_items",
  "message_popup_get_popup_notifications",
  "core_message_get_conversations",
  "core_message_get_self_conversation",
  "core_message_message_search_users",
  "core_group_get_course_user_groups",
  "core_group_get_groups_for_selector",
  // Fase 2
  "mod_quiz_get_attempt_review", // solo intentos ya terminados (se comprueba antes)
  "mod_quiz_get_combined_review_options",
  "core_course_get_updates_since",
  // Fase 3
  "core_calendar_get_calendar_events",
  "core_calendar_get_calendar_export_token",
  "gradereport_overview_get_course_grades",
  "core_message_get_conversation_messages", // no marca como leído
]);

/** Funciones que modifican Moodle: solo con el modo escritura activado. */
export const FUNCIONES_ESCRITURA = new Set([
  "core_files_get_unused_draft_itemid",
  "mod_assign_start_submission",
  "mod_assign_save_submission",
  "mod_assign_submit_for_grading",
  "mod_assign_remove_submission",
  "core_message_send_messages_to_conversation",
  "core_message_send_instant_messages",
  "mod_forum_add_discussion_post",
  "mod_forum_add_discussion",
  "mod_forum_update_discussion_post",
  "mod_forum_delete_post",
]);

/**
 * tool_mobile_get_content ejecuta "pantallas móviles" de cualquier plugin, así que se restringe a una
 * lista cerrada de componente + método. Los argumentos que hacen que la pantalla GUARDE algo
 * (p. ej. `status` en asistencia) exigen el modo escritura.
 */
const CONTENIDO_MOVIL = {
  mod_attendance: {
    metodos: new Set(["mobile_view_activity", "mobile_user_form"]),
    argsEscritura: new Set(["status", "studentpass"]),
    metodoEscritura: "mobile_view_activity",
  },
};

function motivoContenidoMovil(params = {}, escritura) {
  const regla = CONTENIDO_MOVIL[params.component];
  if (!regla) return `tool_mobile_get_content solo está permitido para: ${Object.keys(CONTENIDO_MOVIL).join(", ")}.`;
  if (!regla.metodos.has(params.method)) return `Método "${params.method}" de ${params.component} no permitido.`;
  const nombres = (params.args ?? []).map((a) => a?.name);
  if (nombres.some((n) => regla.argsEscritura.has(n))) {
    if (!escritura) return `Marcar o guardar en ${params.component} modifica Moodle y el modo escritura está desactivado.`;
    if (params.method !== regla.metodoEscritura) return "Combinación de método y argumentos no permitida.";
  }
  return null;
}

/** Cuestionarios en curso: SOLO con el modo restringido (triple llave, ver restringido.js). */
export const FUNCIONES_RESTRINGIDO = new Set([
  "mod_quiz_get_quiz_access_information",
  "mod_quiz_get_attempt_access_information",
  "mod_quiz_get_attempt_summary",
  "mod_quiz_get_attempt_data",
  "mod_quiz_start_attempt",
  "mod_quiz_save_attempt",
  "mod_quiz_process_attempt",
]);

/** Devuelve null si se permite, o el motivo del rechazo. */
export function motivoFuncionNoPermitida(funcion, { escritura = false, restringido = false, params } = {}) {
  if (funcion === "tool_mobile_get_content") return motivoContenidoMovil(params, escritura);
  // Solo lectura de "Mis archivos privados" (no de otras áreas de archivos).
  if (funcion === "core_files_get_files")
    return params?.component === "user" && params?.filearea === "private" ? null : "core_files_get_files solo está permitido para tus archivos privados.";
  if (FUNCIONES_LECTURA.has(funcion)) return null;
  if (FUNCIONES_ESCRITURA.has(funcion)) return escritura ? null : `"${funcion}" modifica Moodle y el modo escritura está desactivado.`;
  if (FUNCIONES_RESTRINGIDO.has(funcion)) return restringido ? null : `"${funcion}" solo está disponible en el modo restringido (desactivado).`;
  return `"${funcion}" no está en la lista de funciones permitidas de moodle-student-bridge.`;
}

// ------------------------------------------------------------------ 2. archivos que nunca se suben

const RAIZ_PROYECTO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Nombres de archivo que suelen contener secretos. */
const NOMBRES_SECRETOS = [
  /^\.env(\..*)?$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx|ovpn|asc|gpg|ppk)$/i,
  /^(credentials|secrets?)(\.[a-z]+)?$/i,
  /^\.?(npmrc|netrc|git-credentials|pgpass|htpasswd)$/i,
  /^\.claude\.json(\..*)?$/i,
  /^historial\.jsonl$/i,
  /^(login data|cookies|web data)$/i, // perfiles de navegador
];

/** Carpetas protegidas (además de cualquier carpeta oculta). */
function carpetasProtegidas() {
  const h = homedir();
  return [
    RAIZ_PROYECTO,
    resolve(h, ".moodle-student-bridge"),
    resolve(h, ".claude"),
    resolve(h, "AppData", "Roaming"),
    resolve(h, "Library"),
    ...(process.env.MOODLE_HISTORIAL ? [dirname(resolve(process.env.MOODLE_HISTORIAL))] : []),
  ];
}

/** AppData\Local está protegido salvo su carpeta Temp (donde se suelen generar archivos). */
function enAppDataLocalNoTemp(ruta) {
  const local = resolve(homedir(), "AppData", "Local");
  return dentroDe(ruta, local) && !dentroDe(ruta, resolve(local, "Temp"));
}

const comparar = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
export function dentroDe(ruta, carpeta) {
  const r = comparar(resolve(ruta));
  const c = comparar(resolve(carpeta));
  return r === c || r.startsWith(c.endsWith(sep) ? c : c + sep);
}

/**
 * Motivo por el que un archivo local NO puede subirse a Moodle, o null si está permitido.
 * Recibe la ruta real (symlinks ya resueltos) para que no se pueda esquivar con enlaces.
 */
export function motivoArchivoBloqueado(rutaReal) {
  const ruta = resolve(rutaReal);
  const nombre = basename(ruta);
  if (NOMBRES_SECRETOS.some((re) => re.test(nombre))) return `"${nombre}" parece contener credenciales o claves.`;
  const partes = ruta.split(/[\\/]+/).filter(Boolean);
  if (partes.some((p) => p.startsWith(".") && p !== "." && p !== ".."))
    return "Está dentro de una carpeta oculta o es un archivo oculto (ej. .ssh, .config, .git).";
  for (const c of carpetasProtegidas()) if (dentroDe(ruta, c)) return `Está en una carpeta protegida (${c}).`;
  if (enAppDataLocalNoTemp(ruta)) return "Está en datos de aplicaciones (AppData\\Local).";
  return null;
}

// ------------------------------------------------------------------ 3. limpieza de secretos

/** Reemplaza el token (y cualquier parámetro token=/wstoken=) por [oculto]. */
export function limpiarSecretos(texto, secretos = []) {
  if (typeof texto !== "string" || !texto) return texto;
  let t = texto;
  for (const s of secretos) if (s && s.length >= 8) t = t.split(s).join("[oculto]");
  return t
    .replace(/(\b(?:ws)?token=)[^&\s"'<>]+/gi, "$1[oculto]")
    .replace(/(moodlemobile:\/\/token=)[A-Za-z0-9+/=]+/gi, "$1[oculto]");
}
