import { test } from "node:test";
import assert from "node:assert/strict";
import { REQUISITOS, faltantes, funcionesDelSitio, noSoportadas, ocultarActivo } from "../src/compatibilidad.js";
import { FUNCIONES_ESCRITURA, FUNCIONES_LECTURA } from "../src/seguridad.js";
import { Moodle } from "../src/moodle.js";
import { formatearEvento } from "../src/resumen.js";

test("sin lista de funciones del sitio no se oculta nada", () => {
  assert.equal(funcionesDelSitio({ functions: [] }), null);
  assert.deepEqual(faltantes("calificaciones", null), []);
});

test("se ocultan solo las herramientas cuya función esencial falta", () => {
  const d = funcionesDelSitio({ functions: [{ name: "mod_assign_get_assignments" }] });
  assert.deepEqual(faltantes("listar_tareas", d), []);
  assert.deepEqual(faltantes("calificaciones", d), ["gradereport_user_get_grade_items"]);
  assert.deepEqual(faltantes("estado_conexion", d), [], "las de diagnóstico nunca se ocultan");
  assert.deepEqual(Object.keys(noSoportadas(["listar_tareas", "calificaciones"], d)), ["calificaciones"]);
});

test("todas las funciones requeridas están en la lista permitida del MCP", () => {
  const permitidas = new Set([...FUNCIONES_LECTURA, ...FUNCIONES_ESCRITURA, "tool_mobile_get_content", "core_files_get_files"]); // estas dos con reglas propias en seguridad.js
  for (const [h, fs] of Object.entries(REQUISITOS)) for (const f of fs) assert.ok(permitidas.has(f), `${h}: ${f}`);
});

test("MOODLE_OCULTAR_NO_SOPORTADAS=0 desactiva el ocultado", () => {
  assert.equal(ocultarActivo({}), true);
  assert.equal(ocultarActivo({ MOODLE_OCULTAR_NO_SOPORTADAS: "0" }), false);
});

test("caché: se reutiliza y se vacía con limpiarCache", async () => {
  const m = new Moodle({ url: "https://moodle.uni.edu", token: "t".repeat(32) });
  let llamadas = 0;
  m.llamar = async () => ++llamadas;
  assert.equal(await m.llamarCache("core_enrol_get_users_courses", { userid: 1 }), 1);
  assert.equal(await m.llamarCache("core_enrol_get_users_courses", { userid: 1 }), 1, "segunda vez desde caché");
  m.limpiarCache();
  assert.equal(await m.llamarCache("core_enrol_get_users_courses", { userid: 1 }), 2);
});

test("enlace de entrega: la tarea en Moodle en modo de subida", () => {
  const m = new Moodle({ url: "https://moodle.uni.edu/", token: "t".repeat(32) });
  assert.equal(m.enlaceEntrega(700), "https://moodle.uni.edu/mod/assign/view.php?id=700&action=editsubmission");
  const ev = { name: "Informe vence", modulename: "assign", url: "https://moodle.uni.edu/mod/assign/view.php?id=700", timesort: 2e9, action: { actionable: true, name: "Agregar entrega" }, course: { fullname: "Física" } };
  assert.match(formatearEvento(ev), /📤 Entregar en Moodle: https:\/\/moodle\.uni\.edu\/mod\/assign\/view\.php\?id=700&action=editsubmission/);
  assert.doesNotMatch(formatearEvento({ ...ev, modulename: "quiz", url: "https://moodle.uni.edu/mod/quiz/view.php?id=8" }), /Entregar en Moodle/);
});
