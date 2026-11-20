// Flujo completo del modo remoto con archivos, contra un Moodle FALSO levantado en el propio test:
// descargar por enlace → subir desde el "celular" → preparar_entrega(subida) → confirmar → Moodle recibe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { unzipSync, strFromU8 } from "fflate";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { generarClave } from "../src/remoto.js";

const PDF = Buffer.from("%PDF-1.4 apuntes de prueba");
const TOKEN = "e".repeat(32);

/** Moodle mínimo: lo justo para un curso con un PDF y una tarea que acepta 1 .pdf. */
function moodleFalso() {
  const recibido = { subidas: [], guardado: null, pluginfileConToken: 0 };
  let entregado = false;
  const srv = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const cuerpo = await new Promise((ok) => {
      const p = [];
      req.on("data", (c) => p.push(c));
      req.on("end", () => ok(Buffer.concat(p)));
    });
    const json = (o) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(o));
    };
    if (url.pathname.startsWith("/webservice/pluginfile.php")) {
      if (url.searchParams.get("token") === TOKEN) recibido.pluginfileConToken++;
      res.writeHead(200, { "content-type": "application/pdf" });
      return res.end(PDF);
    }
    if (url.pathname === "/webservice/upload.php") {
      const nombre = cuerpo.toString("latin1").match(/filename="([^"]+)"/)?.[1];
      recibido.subidas.push({ nombre, tieneContenido: cuerpo.includes(Buffer.from("informe final")) });
      return json([{ itemid: 4321, filename: nombre }]);
    }
    const p = new URLSearchParams(cuerpo.toString());
    const fn = p.get("wsfunction");
    const tarea = {
      id: 77, cmid: 700, name: "Informe final", course: 5, duedate: Math.floor(Date.now() / 1000) + 86400, cutoffdate: 0,
      allowsubmissionsfromdate: 0, submissiondrafts: 0, teamsubmission: 0, timelimit: 0, attemptreopenmethod: "none",
      configs: [
        { subtype: "assignsubmission", plugin: "file", name: "enabled", value: "1" },
        { subtype: "assignsubmission", plugin: "file", name: "maxfilesubmissions", value: "1" },
        { subtype: "assignsubmission", plugin: "file", name: "maxsubmissionsizebytes", value: "1048576" },
        { subtype: "assignsubmission", plugin: "file", name: "filetypeslist", value: ".pdf" },
      ],
    };
    const r = {
      core_webservice_get_site_info: { userid: 9, fullname: "Estudiante Prueba", sitename: "Moodle falso", usermaxuploadfilesize: 1048576, functions: [] },
      core_enrol_get_users_courses: [{ id: 5, fullname: "Física", shortname: "fis" }],
      core_course_get_contents: [{ name: "Unidad 1", modules: [{ id: 50, name: "Apuntes", modname: "resource", contents: [{ type: "file", filename: "apuntes.pdf", filepath: "/", filesize: PDF.length, mimetype: "application/pdf", fileurl: `http://127.0.0.1:${srv.address().port}/webservice/pluginfile.php/1/mod_resource/content/1/apuntes.pdf` }] }] }],
      mod_assign_get_assignments: { courses: [{ id: 5, fullname: "Física", shortname: "fis", assignments: [tarea] }] },
      mod_assign_get_submission_status: { lastattempt: { submissionsenabled: true, canedit: true, locked: false, submission: { status: entregado ? "submitted" : "new", plugins: [{ type: "file", fileareas: [{ area: "submission_files", files: entregado ? [{ filename: "informe.pdf" }] : [] }] }] } } },
      core_files_get_unused_draft_itemid: { itemid: 1 },
    }[fn];
    if (fn === "mod_assign_save_submission") {
      recibido.guardado = Object.fromEntries(p);
      entregado = true;
      return json([]);
    }
    if (r === undefined) return json({ exception: "x", errorcode: "nofunc", message: `no simulada: ${fn}` });
    json(r);
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}`, recibido })));
}

async function arrancarRemoto(moodleUrl) {
  const clave = generarClave();
  const puerto = 41000 + Math.floor(Math.random() * 2000);
  const srv = spawn(process.execPath, ["src/index.js", "--http"], {
    env: {
      ...process.env, MOODLE_URL: moodleUrl, MOODLE_TOKEN: TOKEN, MOODLE_REMOTO_CLAVE: clave, PORT: String(puerto),
      MOODLE_REMOTO_URL_PUBLICA: `http://127.0.0.1:${puerto}`, MOODLE_ESCRITURA: "1", MOODLE_REMOTO_ESCRITURA: "1",
      MOODLE_HISTORIAL: `${process.env.TEMP ?? "/tmp"}/msb-remoto-historial.jsonl`,
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  await new Promise((ok, mal) => {
    let log = "";
    const t = setTimeout(() => mal(new Error(log)), 15_000);
    srv.stderr.on("data", (d) => {
      log += d;
      if (log.includes("escuchando")) {
        clearTimeout(t);
        ok();
      }
    });
  });
  const c = new Client({ name: "claude-movil", version: "0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${puerto}/mcp/${clave}`)));
  return { srv, c, base: `http://127.0.0.1:${puerto}` };
}

const texto = (r) => r.content.map((x) => x.text).join("\n");
const enlace = (t, re) => t.match(re)?.[1];

test("remoto con archivos: descargar por enlace, subir desde el celular y entregar", async () => {
  const moodle = await moodleFalso();
  const { srv, c } = await arrancarRemoto(moodle.url);
  try {
    // 1. Descargar materiales → ZIP y archivo suelto, enlaces de un solo uso sin token
    const d = texto(await c.callTool({ name: "descargar_materiales", arguments: { curso: "fisica" } }));
    const zipUrl = enlace(d, /\[Descargar todo en un ZIP\]\(([^)]+)\)/);
    const pdfUrl = enlace(d, /\[apuntes\.pdf\]\(([^)]+)\)/);
    assert.ok(zipUrl && pdfUrl, d);
    assert.ok(!d.includes(TOKEN) && !zipUrl.includes("token"), "el token no aparece en los enlaces");
    const zip = await fetch(zipUrl);
    assert.equal(zip.status, 200);
    assert.match(zip.headers.get("content-disposition"), /attachment; filename="fis\.zip"/);
    const contenido = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    assert.equal(strFromU8(Object.values(contenido)[0]), PDF.toString());
    assert.equal((await fetch(zipUrl)).status, 404, "un solo uso");
    assert.equal(Buffer.from(await (await fetch(pdfUrl)).arrayBuffer()).toString(), PDF.toString());
    assert.ok(moodle.recibido.pluginfileConToken >= 2, "el servidor pidió los archivos a Moodle con el token");

    // 2. Enlace de subida con las reglas de la tarea
    const s = texto(await c.callTool({ name: "preparar_subida", arguments: { tarea: "informe" } }));
    const subirUrl = enlace(s, /\[Elegir y subir el archivo\]\(([^)]+)\)/);
    const idSubida = s.match(/Id de la subida: (\S+)/)?.[1];
    assert.ok(subirUrl && idSubida, s);
    const pagina = await (await fetch(subirUrl)).text();
    assert.match(pagina, /Tipos permitidos: <b>\.pdf<\/b>/);
    assert.match(pagina, /accept="\.pdf"/);

    // 3. Un .docx se rechaza en la misma página; el .pdf se acepta
    const subir = (nombre, datos) => {
      const f = new FormData();
      f.append("archivo", new Blob([datos]), nombre);
      return fetch(subirUrl, { method: "POST", body: f });
    };
    const malo = await subir("informe.docx", "x");
    assert.equal(malo.status, 400);
    assert.match(await malo.text(), /no está permitido/);
    const bueno = await subir("informe.pdf", "%PDF informe final");
    assert.equal(bueno.status, 200);
    assert.match(await bueno.text(), /Recibido: informe\.pdf/);
    assert.match(await (await subir("otro.pdf", "y")).text(), /Ya recibimos/, "un solo uso");

    // 4. Vista previa con la subida y confirmación
    const prev = texto(await c.callTool({ name: "preparar_entrega", arguments: { tarea: "informe", subida: "ultima" } }));
    assert.match(prev, /Archivos \(1\): informe\.pdf/);
    const codigo = prev.match(/Código de confirmación: (\w{6})/)?.[1];
    assert.ok(codigo, prev);
    assert.equal(moodle.recibido.subidas.length, 0, "preparar no sube nada");
    const ok = texto(await c.callTool({ name: "confirmar", arguments: { codigo } }));
    assert.match(ok, /✔ Entrega guardada/);
    assert.deepEqual(moodle.recibido.subidas, [{ nombre: "informe.pdf", tieneContenido: true }]);
    assert.equal(moodle.recibido.guardado["plugindata[files_filemanager]"], "4321");

    // 5. La subida se borró del servidor
    const otra = await c.callTool({ name: "preparar_entrega", arguments: { tarea: "informe", subida: idSubida } });
    assert.match(texto(otra), /no existe o caducó/);
    assert.equal((await fetch(subirUrl)).status, 404);
  } finally {
    await c.close().catch(() => {});
    srv.kill();
    moodle.srv.close();
  }
});
