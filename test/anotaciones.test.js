import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { ANOTACIONES } from "../src/anotaciones.js";

/** Nombres de todas las herramientas registradas con herramienta("nombre", …) en src/. */
function herramientasDelCodigo() {
  const nombres = new Set();
  for (const f of readdirSync(new URL("../src/", import.meta.url))) {
    if (!f.endsWith(".js")) continue;
    const codigo = readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
    for (const m of codigo.matchAll(/\bherramienta\(\s*"([a-z_]+)"/g)) nombres.add(m[1]);
  }
  return nombres;
}

test("cada herramienta tiene título y readOnlyHint o destructiveHint", () => {
  const nombres = herramientasDelCodigo();
  assert.ok(nombres.size >= 40, `se esperaban unas 45 herramientas, hay ${nombres.size}`);
  for (const n of nombres) {
    const a = ANOTACIONES[n];
    assert.ok(a, `falta la anotación de ${n}`);
    assert.ok(a.title?.length > 2, `${n} sin title`);
    assert.equal(typeof a.readOnlyHint, "boolean", `${n} sin readOnlyHint`);
    if (!a.readOnlyHint) assert.equal(typeof a.destructiveHint, "boolean", `${n} sin destructiveHint`);
  }
  for (const n of Object.keys(ANOTACIONES)) assert.ok(nombres.has(n), `anotación sobrante: ${n}`);
});

test("las preparar_* son de solo lectura y confirmar es destructiva", () => {
  for (const [n, a] of Object.entries(ANOTACIONES)) if (n.startsWith("preparar_")) assert.equal(a.readOnlyHint, true, n);
  assert.equal(ANOTACIONES.confirmar.destructiveHint, true);
});

test("el plugin de Claude usa la misma versión que el paquete", () => {
  const leer = (r) => JSON.parse(readFileSync(new URL(`../${r}`, import.meta.url), "utf8"));
  const { version } = leer("package.json");
  assert.equal(leer("plugin/.claude-plugin/plugin.json").version, version);
  const args = leer("plugin/.mcp.json").mcpServers["moodle-student-bridge"].args;
  assert.ok(args.includes(`moodle-student-bridge@${version}`), "npx debe fijar la versión exacta del paquete");
  assert.equal(leer("plugin-remoto/.claude-plugin/plugin.json").version, version);
  assert.equal(leer("manifest.json").icon, "icon.png");
});
