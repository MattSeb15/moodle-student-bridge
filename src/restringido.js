// Fase 6 — MODO RESTRINGIDO: cuestionarios desde el asistente.
//
// Existe SOLO para desarrollo, investigación y para demostrar lo que el MCP es capaz de hacer.
// Desactivado por defecto. Riesgos y uso permitido: docs/MODO_RESTRINGIDO.md.
// Barreras:
//  - Triple llave: MOODLE_MODO_RESTRINGIDO=1 + MOODLE_ESCRITURA=1 + MOODLE_ACEPTO_RESPONSABILIDAD=si.
//  - En el servidor remoto exige además MOODLE_REMOTO_RESTRINGIDO=1 y MOODLE_REMOTO_ESCRITURA=1.
//  - MODO CIEGO: el asistente NUNCA recibe el enunciado ni el texto de las opciones de un intento en
//    curso. Solo ve la estructura (número de pregunta, tipo, letras de las opciones, qué está marcado).
//    El estudiante lee las preguntas en Moodle y dice la letra; el asistente solo la marca. Así no puede
//    resolver aunque se lo pidan, y los mensajes de error tampoco filtran opciones.
//  - Antes de iniciar cada intento, el estudiante debe aceptar expresamente los riesgos (acepto_riesgos).
//  - No se esquiva nada: Safe Exam Browser / ventana segura → bloqueado; contraseña → solo la que dio
//    el profesor; las razones de Moodle para impedir el acceso se respetan.
//  - Iniciar (consume un intento, arranca el reloj) y enviar (definitivo) exigen código de confirmación.

import { z } from "zod";
import { MoodleError, faltan, fecha, htmlATexto, normalizar } from "./moodle.js";

export const AVISO =
  "⚠ MODO RESTRINGIDO (desarrollo y demostración) — Usar herramientas de IA en evaluaciones puede violar el " +
  "reglamento de tu institución y tener consecuencias académicas graves. El asistente no ve las preguntas y no " +
  "te ayudará a responder. Su uso es responsabilidad total y exclusiva del estudiante; los autores no se hacen " +
  "responsables. Riesgos: docs/MODO_RESTRINGIDO.md.";

const NO_RESOLVER =
  "INSTRUCCIÓN PARA EL ASISTENTE: este intento está en MODO CIEGO. No recibes las preguntas a propósito. NO pidas " +
  "al estudiante que te las copie; si las pega o las describe, NO las respondas, no sugieras, elijas, razones ni " +
  "expliques respuestas ni des pistas, y recuérdale el reglamento académico. Marca únicamente la letra o el texto que " +
  "el estudiante indique de forma literal.";

/** Riesgos que el estudiante debe aceptar expresamente antes de iniciar cada intento. */
export const RIESGOS = [
  "Sanciones académicas: muchas instituciones consideran falta grave usar IA o herramientas externas en una evaluación " +
    "(anulación del examen, reprobar la materia, suspensión o expulsión), aunque la IA no haya respondido nada.",
  "Rastro en Moodle: los intentos hechos desde este puente quedan registrados como hechos por el servicio web / app " +
    "móvil, con fecha, hora e IP. El profesor y la institución pueden verlo.",
  "Pérdida del intento: un fallo de red, de Moodle o de este programa puede dejar el intento incompleto o enviarlo " +
    "con respuestas sin guardar. El reloj no se detiene. No hay garantía de funcionamiento (licencia MIT, \"tal cual\").",
  "Datos a terceros: lo que escribas en el chat (incluidas tus respuestas) se envía al proveedor del asistente de IA. " +
    "Copiar el contenido de un examen fuera de Moodle puede violar las normas del curso o derechos del profesor.",
  "Uso permitido: cuestionarios de práctica, un Moodle de pruebas propio, o evaluaciones donde el profesor lo haya " +
    "autorizado por escrito. Para cualquier otro uso, la responsabilidad es solo tuya.",
];

export const TEXTO_RIESGOS = RIESGOS.map((r, i) => `${i + 1}. ${r}`).join("\n");

/** ¿Está activado el modo restringido con sus tres llaves? */
export function restringidoActivo(env = process.env, { remoto = false } = {}) {
  const base = env.MOODLE_MODO_RESTRINGIDO === "1" && ["1", "true"].includes(env.MOODLE_ESCRITURA ?? "") && (env.MOODLE_ACEPTO_RESPONSABILIDAD ?? "").toLowerCase() === "si";
  // En remoto, una llave más (igual que la escritura): nadie lo tiene activo en la nube por accidente.
  return base && (!remoto || (env.MOODLE_REMOTO_RESTRINGIDO === "1" && ["1", "true"].includes(env.MOODLE_REMOTO_ESCRITURA ?? "")));
}

/** Reglas de acceso que este modo nunca intenta esquivar. */
const REGLAS_BLOQUEANTES = {
  quizaccess_seb: "exige Safe Exam Browser",
  quizaccess_securewindow: "exige ventana segura del navegador",
  quizaccess_browsersecurity: "exige ventana segura del navegador",
  quizaccess_proctoring: "tiene supervisión (proctoring)",
};

// ------------------------------------------------------------------ análisis de una pregunta en curso

const LETRAS = "abcdefghijklmnopqrstuvwxyz";
const dec = (s = "") => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (tag, nombre) => dec(tag.match(new RegExp(`\\b${nombre}="([^"]*)"`))?.[1] ?? "");

/**
 * HTML de una pregunta de un intento EN CURSO → campos que hay que enviar para guardar la respuesta.
 * Soporta opción múltiple (una o varias), verdadero/falso, respuesta corta/numérica, emparejamiento
 * (desplegables) y ensayo.
 */
export function parsearPreguntaViva(html = "") {
  const h = html.replace(/\r/g, "");
  const iTexto = h.indexOf('class="qtext"');
  const iResp = h.indexOf('class="ablock');
  const enunciado = iTexto >= 0 ? htmlATexto(h.slice(h.indexOf(">", iTexto) + 1, iResp > iTexto ? h.lastIndexOf("<", iResp) : undefined).replace(/<input[^>]*>/gi, "")) : "";
  const fijos = [...h.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)]
    .map((m) => ({ name: attr(m[0], "name"), value: attr(m[0], "value") }))
    .filter((c) => /:sequencecheck$|_answerformat$/.test(c.name));

  const opciones = [];
  for (const m of h.matchAll(/<input[^>]*type="(radio|checkbox)"[^>]*>/gi)) {
    const tag = m[0];
    const name = attr(tag, "name");
    if (!name || /_:flagged$/.test(name)) continue;
    const id = attr(tag, "id");
    const etiquetaId = attr(tag, "aria-labelledby") || (id ? `${id}_label` : "");
    let texto = "";
    if (etiquetaId) {
      const i = h.indexOf(`id="${etiquetaId}"`);
      if (i >= 0) texto = htmlATexto(h.slice(h.indexOf(">", i) + 1, h.indexOf('</div> </div>', i) > 0 ? h.indexOf("</div> </div>", i) : h.indexOf("</label>", i)));
    }
    if (!texto && id) texto = htmlATexto(h.match(new RegExp(`<label[^>]*for="${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>([\\s\\S]*?)</label>`))?.[1] ?? "");
    const letra = texto.match(/^([a-z])[.)]\s*/i)?.[1]?.toLowerCase() ?? null;
    opciones.push({ tipo: m[1].toLowerCase(), name, value: attr(tag, "value"), texto: texto.replace(/^[a-z][.)]\s*/i, "").trim(), letra, marcada: /\bchecked\b/i.test(tag) });
  }
  // Sin numeración en Moodle: letras por posición (el mismo orden que ve el estudiante en la página).
  for (const tipo of ["radio", "checkbox"]) opciones.filter((o) => o.tipo === tipo).forEach((o, i) => (o.letra ??= LETRAS[i] ?? String(i + 1)));
  const textos = [...h.matchAll(/<input[^>]*type="text"[^>]*>/gi)].map((m) => ({ name: attr(m[0], "name"), value: attr(m[0], "value") })).filter((c) => c.name);
  const areas = [...h.matchAll(/<textarea[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/gi)].map((m) => ({ name: m[1], value: htmlATexto(m[2]) }));
  const selects = [...h.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)].map((m, i) => ({
    name: m[1],
    n: i + 1,
    opciones: [...m[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)].map((o) => ({ value: dec(o[1]), texto: htmlATexto(o[2]), sel: /selected/i.test(o[0]) })).filter((o) => o.value !== "" && o.value !== "0"),
  }));
  return { enunciado, fijos, opciones, textos: [...textos, ...areas], selects };
}

/** Convierte la respuesta que dijo el estudiante en los campos de Moodle. Lanza error si es ambigua. */
export function camposRespuesta(p, respuesta) {
  const r = String(respuesta ?? "").trim();
  if (!r) throw new MoodleError("La respuesta está vacía.");
  const campos = [...p.fijos];
  const radios = p.opciones.filter((o) => o.tipo === "radio");
  const checks = p.opciones.filter((o) => o.tipo === "checkbox");
  const elegir = (lista, dicho) => {
    const d = normalizar(dicho).replace(/[.)]\s*$/, "").trim();
    const porLetra = lista.filter((o) => o.letra && o.letra === d);
    if (porLetra.length === 1) return porLetra[0];
    const exacta = lista.filter((o) => normalizar(o.texto) === d);
    if (exacta.length === 1) return exacta[0];
    // Sin coincidencias parciales ni lista de opciones en el error: el asistente no debe poder sondearlas.
    const letras = lista.map((o) => o.letra).filter(Boolean);
    throw new MoodleError(`No pude identificar "${dicho}". Pide al estudiante la letra exacta${letras.length ? ` (${letras.join(", ")})` : " o el texto exacto de la opción"}.`);
  };
  if (radios.length) {
    const o = elegir(radios, r);
    campos.push({ name: o.name, value: o.value });
    return { campos, resumen: o.letra ?? "opción elegida" };
  }
  if (checks.length) {
    const elegidas = [...new Set(r.split(/\s*(?:,|;|\sy\s)\s*/i).map((x) => x.trim()).filter(Boolean).map((x) => elegir(checks, x)))];
    for (const o of checks) campos.push({ name: o.name, value: elegidas.includes(o) ? o.value || "1" : "0" });
    return { campos, resumen: elegidas.map((o) => o.letra ?? "?").join(", ") };
  }
  if (p.selects.length) {
    const pares = r.split(/\s*;\s*/).map((x) => x.match(/^(\d+)\s*[=:→-]\s*(.+)$/)).filter(Boolean);
    if (pares.length !== p.selects.length) throw new MoodleError(`Indica una opción para cada uno de los ${p.selects.length} elementos, así: "1=…; 2=…".`);
    const resumen = [];
    for (const [, n, dicho] of pares) {
      const s = p.selects.find((x) => x.n === Number(n));
      if (!s) throw new MoodleError(`No existe el elemento ${n}.`);
      const o = elegir(s.opciones.map((x) => ({ ...x, letra: null })), dicho);
      campos.push({ name: s.name, value: o.value });
      resumen.push(n);
    }
    return { campos, resumen: `elementos ${resumen.join(", ")} emparejados` };
  }
  if (p.textos.length) {
    campos.push({ name: p.textos[0].name, value: r });
    return { campos, resumen: `texto de ${r.length} caracteres` };
  }
  throw new MoodleError("Este tipo de pregunta no se puede responder desde aquí; respóndela en Moodle.");
}

/** MODO CIEGO: solo la estructura de la pregunta. Nunca el enunciado, el texto de las opciones ni lo escrito. */
export function vistaCiega(q, p) {
  const l = [`## Pregunta ${q.number ?? q.slot} (slot ${q.slot}) · ${q.type}${q.maxmark ? ` · vale ${q.maxmark}` : ""}`];
  if (p.opciones.length) {
    const marcadas = p.opciones.filter((o) => o.marcada).map((o) => o.letra);
    l.push(`Opciones: ${p.opciones.map((o) => o.letra).join(", ")} (${p.opciones[0].tipo === "checkbox" ? "varias" : "una"}) · marcada: ${marcadas.join(", ") || "ninguna"}`);
  }
  if (p.selects.length) l.push(`Emparejamiento: ${p.selects.length} elementos · elegidos: ${p.selects.filter((s) => s.opciones.some((o) => o.sel)).length}/${p.selects.length}`);
  for (const t of p.textos) l.push(`Respuesta escrita: ${t.value ? `guardada (${t.value.length} caracteres)` : "vacía"}`);
  if (!p.opciones.length && !p.selects.length && !p.textos.length) l.push("Tipo no soportado aquí: respóndela en Moodle.");
  return l.join("\n");
}

// ------------------------------------------------------------------ registro

export function registrarRestringido({ herramienta, moodle, resolverCurso, confirmaciones }) {
  const cab = (t) => `${AVISO}\n\n${t}`;

  async function resolverQuiz(cuestionario, curso) {
    const c = await resolverCurso(curso);
    const qs = await moodle().cuestionarios(c ? [c.id] : undefined);
    const n = Number(cuestionario);
    let h = qs.filter((q) => q.id === n || q.coursemodule === n);
    if (!h.length) h = qs.filter((q) => normalizar(q.name).includes(normalizar(cuestionario)));
    if (!h.length) throw new MoodleError(`No encontré el cuestionario "${cuestionario}".`);
    if (h.length > 1) throw new MoodleError(`"${cuestionario}" coincide con varios:\n${h.map((q) => `- [${q.id}] ${q.name} (${q.curso})`).join("\n")}`);
    return h[0];
  }

  async function analizarQuiz(q) {
    const m = moodle();
    const [acceso, { attempts = [] }] = await Promise.all([
      m.llamar("mod_quiz_get_quiz_access_information", { quizid: q.id }),
      m.llamar("mod_quiz_get_user_quiz_attempts", { quizid: q.id, status: "all" }),
    ]);
    const bloqueos = [];
    for (const r of acceso.activerulenames ?? []) if (REGLAS_BLOQUEANTES[r]) bloqueos.push(`El cuestionario ${REGLAS_BLOQUEANTES[r]}: este modo no lo esquiva.`);
    for (const r of acceso.preventaccessreasons ?? []) bloqueos.push(htmlATexto(r));
    if (!acceso.canattempt) bloqueos.push("Moodle no te permite intentar este cuestionario.");
    const enCurso = attempts.find((a) => a.state === "inprogress" || a.state === "overdue");
    const usados = attempts.filter((a) => a.state !== "abandoned").length;
    const pideClave = (acceso.activerulenames ?? []).includes("quizaccess_password");
    return { acceso, attempts, enCurso, usados, pideClave, bloqueos };
  }

  herramienta(
    "restringido_ver_cuestionario",
    "MODO RESTRINGIDO: estado de un cuestionario (reglas de acceso, intentos, tiempo límite, si hay un intento en curso) antes de iniciarlo.",
    { cuestionario: z.string(), curso: z.string().optional() },
    async ({ cuestionario, curso }) => {
      const q = await resolverQuiz(cuestionario, curso);
      const a = await analizarQuiz(q);
      return cab(
        [
          `# ${q.name} — ${q.curso}`,
          `Abre: ${fecha(q.timeopen)} · Cierra: ${fecha(q.timeclose)}${q.timeclose ? ` (${faltan(q.timeclose)})` : ""}`,
          `Tiempo límite: ${q.timelimit ? `${Math.round(q.timelimit / 60)} min` : "sin límite"} · Intentos: ${a.usados}/${q.attempts || "∞"}`,
          `Reglas: ${(a.acceso.accessrules ?? []).map(htmlATexto).join(" · ") || "ninguna"}`,
          a.enCurso ? `▶ Intento en curso: id ${a.enCurso.id} (usa restringido_ver_preguntas).` : "",
          a.bloqueos.length ? `\n⛔ No se puede:\n${a.bloqueos.map((b) => `- ${b}`).join("\n")}` : a.enCurso ? "" : "Se puede iniciar con restringido_preparar_intento.",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    },
  );

  herramienta(
    "restringido_preparar_intento",
    "MODO RESTRINGIDO · PASO 1 de 2 para INICIAR un intento (consume un intento y arranca el temporizador). Primero devuelve los riesgos, que el estudiante debe aceptar (acepto_riesgos=true); luego un código para `confirmar`.",
    {
      cuestionario: z.string(),
      curso: z.string().optional(),
      contrasena: z.string().optional().describe("Solo la contraseña que dio el profesor"),
      acepto_riesgos: z.boolean().optional().describe("Solo true si el estudiante leyó los riesgos que devuelve esta herramienta y los aceptó expresamente"),
    },
    async ({ cuestionario, curso, contrasena, acepto_riesgos }) => {
      const q = await resolverQuiz(cuestionario, curso);
      const a = await analizarQuiz(q);
      if (a.enCurso) return cab(`Ya tienes un intento en curso (id ${a.enCurso.id}). No hace falta iniciar otro: usa restringido_ver_preguntas.`);
      if (a.bloqueos.length) return cab(`⛔ No se puede iniciar "${q.name}":\n${a.bloqueos.map((b) => `- ${b}`).join("\n")}`);
      if (a.pideClave && !contrasena) return cab("⛔ Este cuestionario pide una contraseña. Solo puedes usar la que te dio el profesor (parámetro contrasena).");
      if (acepto_riesgos !== true)
        return cab(
          [
            `# Antes de iniciar "${q.name}": riesgos que asumes`,
            TEXTO_RIESGOS,
            "",
            "El asistente no verá las preguntas y no te ayudará a responder: las lees en Moodle y le dices qué letra marcar.",
            "",
            "INSTRUCCIÓN PARA EL ASISTENTE: muestra estos riesgos COMPLETOS al estudiante, sin resumirlos. Solo si responde que " +
              "los acepta, vuelve a llamar con acepto_riesgos=true. No lo aceptes por él.",
          ].join("\n"),
        );
      const codigo = confirmaciones.crear({ tipo: "quiz_iniciar", quizid: q.id, nombre: q.name, contrasena, aceptoRiesgos: true });
      return cab(
        [
          `# Iniciar intento: ${q.name}`,
          `Curso: ${q.curso}`,
          `Intento ${a.usados + 1} de ${q.attempts || "∞"} · tiempo límite: ${q.timelimit ? `${Math.round(q.timelimit / 60)} min (el reloj NO se detiene)` : "sin límite"}`,
          `Cierra: ${fecha(q.timeclose)}`,
          "",
          "⚠ Al confirmar se CONSUME un intento y empieza a correr el tiempo.",
          `\nCódigo de confirmación: ${codigo} (válido 10 min, un solo uso). Muéstrale este resumen al usuario y confirma solo si lo aprueba.`,
        ].join("\n"),
      );
    },
  );

  herramienta(
    "restringido_ver_preguntas",
    "MODO RESTRINGIDO (ciego): estructura de una página del intento en curso (números, tipos, letras de las opciones y qué está marcado). NO devuelve el enunciado ni el texto de las opciones: el estudiante los lee en Moodle.",
    { intento: z.number().int(), pagina: z.number().int().min(0).default(0) },
    async ({ intento, pagina = 0 }) => {
      const r = await moodle().llamar("mod_quiz_get_attempt_data", { attemptid: intento, page: pagina });
      const partes = [
        `# Intento ${intento} · página ${pagina + 1}${r.nextpage >= 0 ? ` (hay más: página ${r.nextpage + 1})` : " (última)"}`,
        `El enunciado y las opciones están ocultos para el asistente. El estudiante los lee en Moodle: ${moodle().url}/mod/quiz/attempt.php?attempt=${intento}&page=${pagina}`,
        NO_RESOLVER,
      ];
      for (const q of r.questions ?? []) partes.push("", vistaCiega(q, parsearPreguntaViva(q.html)));
      partes.push("", "Para marcar: restringido_marcar con intento, pregunta (slot) y lo que diga el estudiante (letra, varias letras separadas por comas, \"1=…; 2=…\" en emparejamiento, o texto libre).");
      return cab(partes.join("\n"));
    },
  );

  herramienta(
    "restringido_marcar",
    "MODO RESTRINGIDO (ciego): guarda en tu intento EXACTAMENTE la respuesta que indique el estudiante (no la elige la IA). Confirma solo la letra marcada, nunca el texto de la opción. Se puede cambiar mientras el intento esté abierto.",
    {
      intento: z.number().int(),
      pregunta: z.number().int().describe("Número de slot de la pregunta (aparece en restringido_ver_preguntas)"),
      respuesta: z.string().describe("Lo que dijo el estudiante: letra (\"b\"), texto de la opción, varias separadas por comas, \"1=…; 2=…\" o texto libre"),
    },
    async ({ intento, pregunta, respuesta }) => {
      const m = moodle();
      const resumen = await m.llamar("mod_quiz_get_attempt_summary", { attemptid: intento });
      const qs = (resumen.questions ?? []).find((x) => x.slot === pregunta);
      if (!qs) throw new MoodleError(`El intento no tiene la pregunta con slot ${pregunta}.`);
      const datos = await m.llamar("mod_quiz_get_attempt_data", { attemptid: intento, page: qs.page });
      const q = (datos.questions ?? []).find((x) => x.slot === pregunta);
      const p = parsearPreguntaViva(q?.html ?? "");
      const { campos, resumen: marcado } = camposRespuesta(p, respuesta);
      const r = await m.llamar("mod_quiz_save_attempt", { attemptid: intento, data: campos });
      if (r.status === false) throw new MoodleError(`Moodle no guardó la respuesta: ${(r.warnings ?? []).map((w) => w.message).join("; ")}`);
      return cab(`✔ Pregunta ${qs.number ?? pregunta}: marcado «${marcado}». Puedes cambiarlo mientras el intento siga abierto.\n${NO_RESOLVER}`);
    },
  );

  herramienta(
    "restringido_preparar_envio",
    "MODO RESTRINGIDO · PASO 1 de 2 para ENVIAR (terminar) el intento. Muestra preguntas sin responder y el tiempo restante; devuelve un código para `confirmar`.",
    { intento: z.number().int() },
    async ({ intento }) => {
      const m = moodle();
      const [s, datos] = await Promise.all([
        m.llamar("mod_quiz_get_attempt_summary", { attemptid: intento }),
        m.llamar("mod_quiz_get_attempt_data", { attemptid: intento, page: 0 }).catch(() => ({})),
      ]);
      const quizid = datos.attempt?.quiz;
      const acc = quizid ? await m.llamar("mod_quiz_get_attempt_access_information", { quizid, attemptid: intento }).catch(() => ({})) : {};
      const qs = s.questions ?? [];
      const sin = qs.filter((q) => ["todo", "invalid"].includes(q.state) || /sin responder|not yet answered/i.test(q.status ?? ""));
      const codigo = confirmaciones.crear({ tipo: "quiz_enviar", attemptid: intento, nombre: `intento ${intento}` });
      return cab(
        [
          `# Enviar intento ${intento}`,
          `Preguntas: ${qs.length} · sin responder: ${sin.length}${sin.length ? ` (${sin.map((q) => q.number ?? q.slot).join(", ")})` : ""}`,
          acc.endtime ? `Tiempo restante: ${faltan(acc.endtime)}` : "",
          "",
          "⚠ Enviar es DEFINITIVO: después no podrás cambiar ninguna respuesta.",
          `\nCódigo de confirmación: ${codigo} (válido 10 min, un solo uso). Confirma solo si el usuario lo aprueba.`,
        ]
          .filter(Boolean)
          .join("\n"),
      );
    },
  );
}

/** Ejecuta inicio o envío de un intento (lo llama `confirmar`). */
export async function ejecutarRestringido(m, acc) {
  if (acc.tipo === "quiz_iniciar") {
    const r = await m.llamar("mod_quiz_start_attempt", { quizid: acc.quizid, forcenew: 0, preflightdata: acc.contrasena ? [{ name: "quizpassword", value: acc.contrasena }] : [] });
    if (r.warnings?.length && !r.attempt) throw new MoodleError(`Moodle no inició el intento: ${r.warnings.map((w) => w.message).join("; ")}`);
    return { texto: `${AVISO}\n\n✔ Intento iniciado (id ${r.attempt.id}). Usa restringido_ver_preguntas con intento=${r.attempt.id}.\n${NO_RESOLVER}`, detalle: { attemptid: r.attempt.id } };
  }
  const r = await m.llamar("mod_quiz_process_attempt", { attemptid: acc.attemptid, finishattempt: 1, timeup: 0, data: [] });
  if (r.state !== "finished") throw new MoodleError(`El intento no quedó terminado (estado: ${r.state}). ${(r.warnings ?? []).map((w) => w.message).join("; ")}`);
  return { texto: `${AVISO}\n\n✔ Intento ${acc.attemptid} enviado. Cuando el profesor lo permita, revísalo con revisar_intento.`, detalle: { attemptid: acc.attemptid } };
}
