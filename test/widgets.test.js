import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { UI, htmlWidget, metaUi, sanear } from "../src/widgets.js";

test("cada widget es un HTML con un script de módulo válido", () => {
  const dir = mkdtempSync(join(tmpdir(), "msb-widgets-"));
  for (const clave of Object.keys(UI)) {
    const html = htmlWidget(clave);
    const scripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1, clave);
    assert.ok(!/export\s*\{[^}]*\};?\s*$/.test(scripts[0][1].trim()), "sin export suelto al final");
    const f = join(dir, `${clave}.mjs`);
    writeFileSync(f, scripts[0][1]);
    execFileSync(process.execPath, ["--check", f]); // lanza si hay error de sintaxis
  }
});

test("metaUi da la clave nueva y la antigua", () => {
  assert.deepEqual(metaUi("notas"), { ui: { resourceUri: UI.notas }, "ui/resourceUri": UI.notas });
  assert.throws(() => metaUi("nada"));
});

test("sanear recorre objetos y listas y solo toca textos", () => {
  const r = sanear({ a: "x-TOKEN", b: [1, "TOKEN", { c: null, d: "TOKEN!" }], e: true }, (t) => t.replaceAll("TOKEN", "***"));
  assert.deepEqual(r, { a: "x-***", b: [1, "***", { c: null, d: "***!" }], e: true });
});
