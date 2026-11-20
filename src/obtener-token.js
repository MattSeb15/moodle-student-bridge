#!/usr/bin/env node
// Asistente para obtener el token de la app móvil de Moodle y guardarlo en .env.
// Uso: npm run token            (pregunta todo)
//      npm run token -- https://moodle.miuniversidad.edu

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const preguntar = (texto, oculto = false) =>
  new Promise((ok) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      rl._writeToOutput = (s) => rl.output.write(s.startsWith(texto) ? texto : s.includes("\n") ? "\n" : "*");
    }
    rl.question(texto, (r) => {
      rl.close();
      ok(r.trim());
    });
  });

function guardarEnv(url, token) {
  const ruta = ".env";
  let lineas = existsSync(ruta) ? readFileSync(ruta, "utf8").split(/\r?\n/) : [];
  lineas = lineas.filter((l) => l && !/^\s*MOODLE_(URL|TOKEN)\s*=/.test(l));
  lineas.unshift(`MOODLE_URL=${url}`, `MOODLE_TOKEN=${token}`);
  writeFileSync(ruta, lineas.join("\n") + "\n");
}

async function comprobar(url, token) {
  const res = await fetch(`${url}/webservice/rest/server.php`, {
    method: "POST",
    body: new URLSearchParams({ wstoken: token, wsfunction: "core_webservice_get_site_info", moodlewsrestformat: "json" }),
  });
  const d = await res.json();
  if (d.exception) throw new Error(`${d.message} (${d.errorcode})`);
  return d;
}

/** Extrae el token de "moodlemobile://token=BASE64" (o solo el BASE64). */
function decodificarLaunch(entrada) {
  const b64 = entrada.replace(/^.*token=/, "").trim();
  const partes = Buffer.from(b64, "base64").toString("utf8").split(":::");
  if (partes.length < 2 || !/^[0-9a-f]{32}$/i.test(partes[1])) throw new Error("No parece un enlace moodlemobile:// válido.");
  return partes[1];
}

let url = process.argv[2] || (await preguntar("URL de tu Moodle (ej. https://moodle.miuni.edu): "));
url = url.replace(/\/+$/, "");
if (!/^https?:\/\//.test(url)) url = `https://${url}`;

console.log(`
¿Cómo inicias sesión en Moodle?
  1) Con usuario y contraseña de Moodle
  2) Con Microsoft / Google / otro inicio de sesión único (SSO)`);
const modo = await preguntar("Elige 1 o 2: ");

let token;
if (modo === "1") {
  const username = await preguntar("Usuario: ");
  const password = await preguntar("Contraseña: ", true);
  const res = await fetch(`${url}/login/token.php`, {
    method: "POST",
    body: new URLSearchParams({ username, password, service: "moodle_mobile_app" }),
  });
  const d = await res.json();
  if (!d.token) {
    console.error(`\nNo se pudo obtener el token: ${d.error ?? JSON.stringify(d)}`);
    console.error("Si entras con SSO, vuelve a ejecutar y elige la opción 2.");
    process.exit(1);
  }
  token = d.token;
} else {
  console.log(`
1. Inicia sesión en Moodle en tu navegador.
2. Abre las DevTools (F12) → pestaña Network.
3. Abre este enlace en la misma pestaña:

   ${url}/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=${Math.floor(Math.random() * 1e6)}&urlscheme=moodlemobile

4. Busca la petición que redirige a "moodlemobile://token=..." y copia ese enlace completo.
`);
  token = decodificarLaunch(await preguntar("Pega aquí el enlace moodlemobile://token=...: "));
}

try {
  const sitio = await comprobar(url, token);
  guardarEnv(url, token);
  console.log(`\n✔ Token válido para ${sitio.fullname} en "${sitio.sitename}". Guardado en .env`);
} catch (e) {
  console.error(`\nEl token no funcionó: ${e.message}`);
  process.exit(1);
}
