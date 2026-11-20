import { test } from "node:test";
import assert from "node:assert/strict";
import { Sitios, leerSitios } from "../src/sitios.js";
import { Anonimizador, aliasDe, variantesNombre } from "../src/privacidad.js";
import { PROMPTS } from "../src/prompts.js";

// ---------------- varios Moodle

test("leerSitios: principal y adicionales con nombre", () => {
  const s = leerSitios({
    MOODLE_URL: "https://uni.edu",
    MOODLE_TOKEN: "a".repeat(32),
    MOODLE_URL_INST: "https://inst.edu",
    MOODLE_TOKEN_INST: "b".repeat(32),
    MOODLE_NOMBRE_INST: "instituto",
    MOODLE_URL_2: "https://otro.edu",
    MOODLE_TOKEN_2: "c".repeat(32),
  });
  assert.deepEqual(s.map((x) => [x.nombre, x.url]), [["principal", "https://uni.edu"], ["2", "https://otro.edu"], ["instituto", "https://inst.edu"]]);
  assert.throws(() => leerSitios({ MOODLE_URL: "x", MOODLE_TOKEN: "y", MOODLE_NOMBRE: "uni", MOODLE_URL_B: "z", MOODLE_TOKEN_B: "w", MOODLE_NOMBRE_B: "Uni" }), /dos sitios/);
});

test("Sitios: cambiar de sitio crea otro cliente y avisa a los suscriptores", () => {
  const s = new Sitios([{ nombre: "uni", url: "https://uni.edu", token: "t1" }, { nombre: "instituto", url: "https://inst.edu", token: "t2" }]);
  let avisos = 0;
  s.alCambiar.push(() => avisos++);
  assert.equal(s.actual().url, "https://uni.edu");
  s.usar("inst");
  assert.equal(s.actual().url, "https://inst.edu");
  s.usar("instituto"); // mismo sitio: no avisa otra vez
  assert.equal(avisos, 1);
  assert.deepEqual(s.tokens(), ["t1", "t2"]);
  assert.throws(() => s.usar("colegio"), /No hay un sitio/);
});

test("Sitios hereda el modo escritura en cada cliente", () => {
  const s = new Sitios([{ nombre: "uni", url: "https://uni.edu", token: "t" }], { escritura: true });
  assert.equal(s.actual().escritura, true);
});

// ---------------- modo anónimo

const ana = { id: 11, fullname: "PÉREZ GÓMEZ ANA LUCÍA", firstname: "ANA LUCÍA", lastname: "PÉREZ GÓMEZ", email: "aperez@uni.edu" };
const luis = { id: 12, fullname: "MORA LUIS", firstname: "LUIS", lastname: "MORA" };

test("aliasDe es estable, distinto por persona y depende de la semilla", () => {
  assert.equal(aliasDe(11, "s"), aliasDe(11, "s"));
  assert.notEqual(aliasDe(11, "s"), aliasDe(12, "s"));
  assert.notEqual(aliasDe(11, "s"), aliasDe(11, "otra"));
  assert.match(aliasDe(11, "s"), /^Estudiante-[A-Z2-9]{4}$/);
});

test("variantesNombre: completo, en ambos órdenes, nombre+apellido y correo; nunca una palabra sola", () => {
  const v = variantesNombre(ana);
  for (const x of ["PÉREZ GÓMEZ ANA LUCÍA", "ANA LUCÍA PÉREZ GÓMEZ", "ANA PÉREZ", "PÉREZ ANA", "aperez@uni.edu"]) assert.ok(v.includes(x), x);
  assert.ok(v.every((x) => x.includes(" ") || x.includes("@")));
});

test("Anonimizador reemplaza nombres de compañeros en cualquier texto, sin tocar palabras sueltas", () => {
  const a = new Anonimizador({ activo: true, semilla: "s" });
  a.cargar([ana, luis]);
  const A = aliasDe(11, "s");
  const L = aliasDe(12, "s");
  const t = a.aplicar("- PÉREZ GÓMEZ ANA LUCÍA · Estudiante\nGracias Ana Pérez! Escríbele a aperez@uni.edu. Luis Mora respondió. Ana dijo hola. Moral alta.");
  assert.ok(t.includes(A) && t.includes(L));
  assert.doesNotMatch(t, /PÉREZ|Pérez|aperez|Luis Mora/);
  assert.match(t, /Ana dijo hola/, "un nombre suelto no se toca (evita falsos positivos)");
  assert.match(t, /Moral alta/, "no reemplaza dentro de otras palabras");
  assert.deepEqual(a.resolver(`mándale a ${A.toLowerCase()}`), { id: 11, fullname: ana.fullname });
});

test("Anonimizador desactivado no cambia nada", () => {
  const a = new Anonimizador({ activo: false });
  a.cargar([ana]);
  assert.equal(a.aplicar("PÉREZ GÓMEZ ANA LUCÍA"), "PÉREZ GÓMEZ ANA LUCÍA");
  assert.equal(a.resolver("Estudiante-ABCD"), null);
});

test("Anonimizador.preparar excluye profesores y al propio usuario", async () => {
  const m = {
    sitio: async () => ({ userid: 1 }),
    cursos: async () => [{ id: 5 }],
    participantes: async () => [
      { id: 1, fullname: "YO MISMO", roles: [{ shortname: "student" }] },
      { id: 2, fullname: "PROFE TITULAR", roles: [{ shortname: "editingteacher" }] },
      { ...luis, roles: [{ shortname: "student" }] },
    ],
  };
  const a = new Anonimizador({ activo: true, semilla: "s" });
  await a.preparar(m);
  assert.equal(a.aplicar("YO MISMO, PROFE TITULAR y MORA LUIS"), `YO MISMO, PROFE TITULAR y ${aliasDe(12, "s")}`);
});

// ---------------- prompts

test("prompts: todos generan instrucciones con herramientas reales y los de estudio piden integridad", () => {
  const herramientas = ["resumen_semanal", "calendario", "asistencia", "resumen_notas", "novedades", "cuestionarios", "revisar_intento", "ver_tarea"];
  for (const [nombre, p] of Object.entries(PROMPTS)) {
    const t = p.texto({ curso: "Física", tarea: "Guía 6", tema: "Ohm", horas: "24" });
    assert.ok(t.length > 100, nombre);
    assert.ok(herramientas.some((h) => t.includes(h)), `${nombre} usa herramientas`);
  }
  assert.match(PROMPTS["preparar-examen"].texto({ curso: "x" }), /no redactes el trabajo por mí/);
  assert.match(PROMPTS["revisar-tarea"].texto({ tarea: "x" }), /No entregues nada/);
  assert.match(PROMPTS["ponme-al-dia"].texto({ horas: "24" }), /últimas 24 horas/);
});
