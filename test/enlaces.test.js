import { test } from "node:test";
import assert from "node:assert/strict";
import { Enlaces, disposicion } from "../src/enlaces.js";

test("enlaces de descarga: id impredecible, un solo uso y caducan", () => {
  process.env.MOODLE_REMOTO_URL_PUBLICA = "https://mi.servidor/";
  let t = 0;
  const e = new Enlaces(() => t);
  const a = e.descarga(async () => ({}), { nombre: "a.pdf" });
  const b = e.descarga(async () => ({}), { nombre: "b.pdf" });
  assert.match(a.url, /^https:\/\/mi\.servidor\/d\/[A-Za-z0-9_-]{24}$/);
  assert.notEqual(a.id, b.id);
  assert.ok(e.tomarDescarga(a.id));
  assert.equal(e.tomarDescarga(a.id), null, "segundo uso");
  t = 16 * 60_000;
  assert.equal(e.tomarDescarga(b.id), null, "caducado");
});

test("subidas: archivos, la más reciente y borrado", () => {
  let t = 0;
  const e = new Enlaces(() => t);
  const s1 = e.subida({ tarea: "x" });
  const s2 = e.subida({ tarea: "y" });
  assert.throws(() => e.archivosDe(s1.id), /Todavía no subiste/);
  Object.assign(e.verSubida(s1.id), { archivos: [{ nombre: "a.pdf", tamano: 3, datos: Buffer.from("abc") }], recibido: 1 });
  Object.assign(e.verSubida(s2.id), { archivos: [{ nombre: "b.pdf", tamano: 2, datos: Buffer.from("ab") }], recibido: 2 });
  assert.equal(e.ultimaSubidaConArchivos(), s2.id);
  assert.equal(e.memoriaSubidas(), 5);
  e.borrar(s2.id);
  assert.equal(e.ultimaSubidaConArchivos(), s1.id);
  t = 31 * 60_000;
  assert.throws(() => e.archivosDe(s1.id), /caducó/);
});

test("sin URL pública no se crean enlaces", () => {
  delete process.env.MOODLE_REMOTO_URL_PUBLICA;
  assert.throws(() => new Enlaces().descarga(async () => ({})), /MOODLE_REMOTO_URL_PUBLICA/);
});

test("Content-Disposition seguro con tildes y comillas", () => {
  assert.equal(disposicion('Física "final".pdf'), `attachment; filename="F_sica _final_.pdf"; filename*=UTF-8''F%C3%ADsica%20%22final%22.pdf`);
});

test("urlPublica: variable explícita primero, luego Render, Railway y Fly", async () => {
  const { urlPublica } = await import("../src/enlaces.js");
  assert.equal(urlPublica({ MOODLE_REMOTO_URL_PUBLICA: "https://propio.dev/", RENDER_EXTERNAL_URL: "https://x.onrender.com" }), "https://propio.dev");
  assert.equal(urlPublica({ RENDER_EXTERNAL_URL: "https://msb.onrender.com" }), "https://msb.onrender.com");
  assert.equal(urlPublica({ RAILWAY_PUBLIC_DOMAIN: "msb.up.railway.app" }), "https://msb.up.railway.app");
  assert.equal(urlPublica({ FLY_APP_NAME: "msb" }), "https://msb.fly.dev");
  assert.equal(urlPublica({}), "");
});
