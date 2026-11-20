#!/usr/bin/env node
// Asistente para obtener el token de la app móvil de Moodle y guardarlo en .env.
// Uso: npm run token            (pregunta todo)
//      npm run token -- https://moodle.miuniversidad.edu
//      npm run token -- --perfil instituto https://moodle.instituto.edu   (segundo Moodle)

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

/** Guarda el sitio en .env. Sin perfil reemplaza el principal; con perfil añade/actualiza MOODLE_*_<PERFIL>. */
function guardarEnv(url, token, perfil) {
  const ruta = ".env";
  const sufijo = perfil ? `_${perfil.toUpperCase().replace(/[^A-Z0-9]/g, "")}` : "";
  const claves = perfil ? ["URL", "TOKEN", "NOMBRE"].map((k) => `MOODLE_${k}${sufijo}`) : ["MOODLE_URL", "MOODLE_TOKEN"];
  let lineas = existsSync(ruta) ? readFileSync(ruta, "utf8").split(/\r?\n/) : [];
  lineas = lineas.filter((l) => l && !claves.includes(l.split("=")[0].trim()));
  const nuevas = [`MOODLE_URL${sufijo}=${url}`, `MOODLE_TOKEN${sufijo}=${token}`, ...(perfil ? [`MOODLE_NOMBRE${sufijo}=${perfil}`] : [])];
  if (perfil) lineas.push(...nuevas);
  else lineas.unshift(...nuevas);
  writeFileSync(ruta, lineas.join("\n") + "\n");
}

const argv = process.argv.slice(2);
const iPerfil = argv.indexOf("--perfil");
const perfil = iPerfil >= 0 ? argv.splice(iPerfil, 2)[1] : undefined;
if (iPerfil >= 0 && !perfil) {
  console.error("Falta el nombre después de --perfil (ej. --perfil instituto)");
  process.exit(1);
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

let url = argv[0] || (await preguntar(`URL de tu Moodle${perfil ? ` (${perfil})` : ""} (ej. https://moodle.miuni.edu): `));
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
  guardarEnv(url, token, perfil);
  console.log(`\n✔ Token válido para ${sitio.fullname} en "${sitio.sitename}". Guardado en .env${perfil ? ` como "${perfil}"` : ""}`);
} catch (e) {
  console.error(`\nEl token no funcionó: ${e.message}`);
  process.exit(1);
}
