#!/usr/bin/env node
// Asistente para obtener el token de la app móvil de Moodle y guardarlo en .env.
// Uso: npm run token            (pregunta todo)
//      npm run token -- https://moodle.miuniversidad.edu
//      npm run token -- --perfil instituto https://moodle.instituto.edu   (segundo Moodle)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { configPublica, decodificarLaunch, enlaceLaunch, nuevoPasaporte, tokenConContrasena } from "./credenciales.js";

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

let url = argv[0] || (await preguntar(`URL de tu Moodle${perfil ? ` (${perfil})` : ""} (ej. https://moodle.miuni.edu): `));
url = url.replace(/\/+$/, "");
if (!/^https?:\/\//.test(url)) url = `https://${url}`;

// Detecta solo cómo se entra a este Moodle (Microsoft/Google, formulario o ambos).
let conf = { sso: [], formulario: true, siteurl: url };
try {
  conf = await configPublica(url);
} catch {}
let modo;
if (conf.sso.length && !conf.formulario) {
  console.log(`\nTu Moodle usa inicio de sesión con ${conf.sso.join(" / ")}.`);
  modo = "2";
} else if (!conf.sso.length) {
  modo = "1";
} else {
  console.log(`
¿Cómo inicias sesión en Moodle?
  1) Con usuario y contraseña de Moodle
  2) Con ${conf.sso.join(" / ")}`);
  modo = await preguntar("Elige 1 o 2: ");
}

let token;
if (modo === "1") {
  const username = await preguntar("Usuario: ");
  const password = await preguntar("Contraseña: ", true);
  try {
    token = await tokenConContrasena(url, username, password);
  } catch (e) {
    console.error(`\nNo se pudo obtener el token: ${e.message}`);
    process.exit(1);
  }
} else {
  const passport = nuevoPasaporte();
  console.log(`
1. Abre tu navegador en una computadora (Chrome o Edge) y presiona F12 → pestaña Console.
2. En esa misma pestaña abre este enlace e inicia sesión:

   ${enlaceLaunch(conf.siteurl, passport)}

3. Al terminar, la consola muestra "Failed to launch 'moodlemobile://token=…'".
   Copia ese enlace (lo que está entre comillas). También está en Network → launch.php → Location.
`);
  try {
    token = decodificarLaunch(await preguntar("Pega aquí el enlace moodlemobile://token=…: "), { siteurl: conf.siteurl, passport });
  } catch (e) {
    console.error(`\n${e.message}`);
    process.exit(1);
  }
}

try {
  const sitio = await comprobar(url, token);
  guardarEnv(url, token, perfil);
  console.log(`\n✔ Token válido para ${sitio.fullname} en "${sitio.sitename}". Guardado en .env${perfil ? ` como "${perfil}"` : ""}`);
} catch (e) {
  console.error(`\nEl token no funcionó: ${e.message}`);
  process.exit(1);
}
