import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, symlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Moodle, MoodleError } from "../src/moodle.js";
import { leerArchivosLocales } from "../src/escritura.js";
import {
  FUNCIONES_ESCRITURA,
  FUNCIONES_LECTURA,
  limpiarSecretos,
  motivoArchivoBloqueado,
  motivoFuncionNoPermitida,
} from "../src/seguridad.js";

const H = homedir();
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------- funciones permitidas

test("lista de funciones: lectura siempre, escritura solo con el modo activado, el resto nunca", () => {
  assert.equal(motivoFuncionNoPermitida("mod_assign_get_assignments"), null);
  assert.match(motivoFuncionNoPermitida("mod_assign_save_submission"), /modo escritura está desactivado/);
  assert.equal(motivoFuncionNoPermitida("mod_assign_save_submission", { escritura: true }), null);
  for (const f of ["core_user_update_users", "mod_assign_view_assign", "core_course_view_course", "mod_quiz_process_attempt", "x"])
    assert.match(motivoFuncionNoPermitida(f, { escritura: true }), /no está en la lista/);
});

test("ninguna función de lectura modifica datos ni marca actividades como vistas", () => {
  for (const f of FUNCIONES_LECTURA) {
    if (/_can_/.test(f)) continue; // solo consultan permisos
    assert.doesNotMatch(f, /_(view|save|submit|update|delete|add|send|remove|start|process|mark|set|create)_/, f);
    assert.ok(!FUNCIONES_ESCRITURA.has(f));
  }
});

test("Moodle.llamar bloquea la escritura ANTES de enviar nada a la red", async () => {
  let llamadas = 0;
  globalThis.fetch = async () => {
    llamadas++;
    return Response.json({});
  };
  const m = new Moodle({ url: "https://m.test", token: "t" });
  await assert.rejects(m.llamar("mod_assign_remove_submission", { userid: 1, assignid: 2 }), (e) => e instanceof MoodleError && e.codigo === "no_permitida");
  await assert.rejects(m.llamar("core_user_update_users"), /no está en la lista/);
  await assert.rejects(m.subirBorrador([{ nombre: "a.zip", datos: Buffer.from("x") }]), /modo escritura/);
  assert.equal(llamadas, 0);
});

// ---------------- archivos que nunca se suben

test("archivos sensibles bloqueados", () => {
  const bloqueados = [
    join(H, ".ssh", "id_rsa"),
    join(H, "Documents", "id_ed25519"),
    join(H, "Documents", ".env"),
    join(H, "proyecto", ".env.local"),
    join(H, "Documents", "certificado.pem"),
    join(H, "Documents", "server.key"),
    join(H, "Documents", "claves.kdbx"),
    join(H, ".config", "algo", "config.json"),
    join(H, "repo", ".git", "config"),
    join(H, ".aws", "credentials"),
    join(H, "Documents", ".npmrc"),
    join(H, ".claude.json"),
    join(H, ".moodle-student-bridge", "historial.jsonl"),
    join(H, "AppData", "Roaming", "Mozilla", "perfil.zip"),
    join(H, "AppData", "Local", "Google", "Chrome", "User Data", "Default", "Login Data"),
    join(RAIZ, "src", "index.js"),
    join(RAIZ, "README.md"),
  ];
  for (const r of bloqueados) assert.ok(motivoArchivoBloqueado(r), `debería bloquear ${r}`);
});

test("archivos normales permitidos", () => {
  const permitidos = [
    join(H, "Documents", "GuiaAPE6.zip"),
    join(H, "Desktop", "informe final.pdf"),
    join(H, "OneDrive", "Escritorio", "tarea", "ejercicios.java"),
    join(H, "AppData", "Local", "Temp", "exportado", "trabajo.docx"),
    join(tmpdir(), "x", "presentacion.pptx"),
  ];
  for (const r of permitidos) assert.equal(motivoArchivoBloqueado(r), null, `debería permitir ${r}`);
});

test("leerArchivosLocales rechaza secretos y acepta archivos normales", async () => {
  const d = await mkdtemp(join(tmpdir(), "msb-seg-"));
  await writeFile(join(d, "tarea.zip"), "zip");
  await writeFile(join(d, ".env"), "MOODLE_TOKEN=x");
  await mkdir(join(d, ".ssh"));
  await writeFile(join(d, ".ssh", "notas.txt"), "x");
  assert.equal((await leerArchivosLocales([join(d, "tarea.zip")]))[0].nombre, "tarea.zip");
  await assert.rejects(leerArchivosLocales([join(d, ".env")]), /por seguridad/);
  await assert.rejects(leerArchivosLocales([join(d, ".ssh", "notas.txt")]), /carpeta oculta/);
  await assert.rejects(leerArchivosLocales([join(d, "tarea.zip"), join(d, ".env")]), /por seguridad/);
});

test("leerArchivosLocales no se deja engañar con un enlace simbólico a un secreto", async (t) => {
  const d = await mkdtemp(join(tmpdir(), "msb-link-"));
  await mkdir(join(d, ".ssh"));
  await writeFile(join(d, ".ssh", "id_rsa"), "CLAVE PRIVADA");
  try {
    await symlink(join(d, ".ssh", "id_rsa"), join(d, "tarea.zip"));
  } catch {
    t.skip("el sistema no permite crear enlaces simbólicos sin privilegios");
    return;
  }
  await assert.rejects(leerArchivosLocales([join(d, "tarea.zip")]), /por seguridad/);
});

// ---------------- limpieza del token

test("limpiarSecretos oculta el token en cualquier forma", () => {
  const tok = "0123456789abcdef0123456789abcdef";
  const t = limpiarSecretos(
    `token ${tok} · https://m.test/webservice/pluginfile.php/1/a.pdf?forcedownload=1&token=${tok} · wstoken=abc123xyz · moodlemobile://token=OTQ2NGYzNzE4MGEx==`,
    [tok],
  );
  assert.ok(!t.includes(tok));
  assert.ok(!t.includes("abc123xyz"));
  assert.ok(!t.includes("OTQ2NGYz"));
  assert.match(t, /token=\[oculto\]/);
  assert.equal(limpiarSecretos("sin secretos", [tok]), "sin secretos");
  assert.equal(limpiarSecretos("corto abc", ["abc"]), "corto abc", "no reemplaza secretos demasiado cortos");
});

test("los errores de Moodle no filtran el token", async () => {
  const tok = "fedcba9876543210fedcba9876543210";
  globalThis.fetch = async () => Response.json({ exception: "x", errorcode: "e", message: `fallo con wstoken=${tok}` });
  const m = new Moodle({ url: "https://m.test", token: tok });
  await assert.rejects(m.llamar("core_webservice_get_site_info"), (e) => !e.message.includes(tok));
});
