// Obtener y renovar el token de Moodle (lo usan la página "Conectar Moodle" del modo remoto y el
// asistente `npm run token`). La contraseña, si se usa, NUNCA se guarda: solo sirve para pedir el token.
//
// Persistencia del token renovado (para que sobreviva reinicios):
//  - Render:  RENDER_API_KEY (+ RENDER_SERVICE_ID, que Render define solo) → actualiza la variable
//             de entorno del servicio y lanza un redeploy.
//  - Archivo: MOODLE_DATOS=/ruta/persistente → guarda token.json (permisos 600).
//  - Si no hay ninguna, el token nuevo se usa en memoria hasta que el servidor se reinicie.

import { createHash, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MoodleError } from "./moodle.js";

const md5 = (s) => createHash("md5").update(s).digest("hex");

export const nuevoPasaporte = () => randomBytes(9).toString("hex");

/** Enlace oficial de Moodle para iniciar sesión (SSO) y obtener el token de la app móvil. */
export function enlaceLaunch(url, passport) {
  return `${url.replace(/\/+$/, "")}/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=${passport}&urlscheme=moodlemobile`;
}

/**
 * "moodlemobile://token=BASE64" (o solo el BASE64, o el token de 32 caracteres) → token.
 * Si se dan siteurl y passport, comprueba la firma md5(siteurl + passport) que pone Moodle, para
 * asegurar que el enlace viene de ESE inicio de sesión.
 */
export function decodificarLaunch(entrada, { siteurl, passport } = {}) {
  const t = String(entrada ?? "").trim();
  if (/^[0-9a-f]{32}$/i.test(t)) return t.toLowerCase();
  const b64 = t.replace(/^.*token=/, "").replace(/[^A-Za-z0-9+/=_-]/g, "");
  let partes;
  try {
    partes = Buffer.from(b64, "base64").toString("utf8").split(":::");
  } catch {
    partes = [];
  }
  if (partes.length < 2 || !/^[0-9a-f]{32}$/i.test(partes[1])) throw new MoodleError("No parece un enlace moodlemobile://token=… válido.", "launch");
  if (siteurl && passport) {
    const esperado = [md5(`${siteurl}${passport}`), md5(`${siteurl.replace(/\/+$/, "")}${passport}`)];
    if (!esperado.includes(partes[0].toLowerCase())) throw new MoodleError("El enlace no corresponde a este inicio de sesión. Usa el botón de esta misma página y vuelve a intentarlo.", "launch");
  }
  return partes[1].toLowerCase();
}

/** Configuración pública del Moodle (sin iniciar sesión): cómo se entra, proveedores, etc. */
export async function configPublica(url) {
  const base = url.replace(/\/+$/, "");
  const res = await fetch(`${base}/lib/ajax/service-nologin.php?args=${encodeURIComponent(JSON.stringify([{ index: 0, methodname: "tool_mobile_get_public_config", args: {} }]))}`, { method: "POST" });
  const r = await res.json().catch(() => null);
  const c = Array.isArray(r) ? r[0]?.data : null;
  if (!c) throw new MoodleError("No se pudo leer la configuración pública de Moodle.", "config");
  return {
    sso: (c.identityproviders ?? []).map((p) => p.name),
    formulario: c.showloginform !== 0 && c.showloginform !== false,
    siteurl: c.httpswwwroot || c.wwwroot || base,
    sitename: c.sitename,
  };
}

/** Usuario y contraseña de Moodle → token (solo en sitios sin SSO obligatorio). */
export async function tokenConContrasena(url, usuario, contrasena) {
  const res = await fetch(`${url.replace(/\/+$/, "")}/login/token.php`, {
    method: "POST",
    body: new URLSearchParams({ username: usuario, password: contrasena, service: "moodle_mobile_app" }),
  });
  const d = await res.json().catch(() => ({}));
  if (!d.token) throw new MoodleError(d.error ? `Moodle rechazó el inicio de sesión: ${d.error}` : "Moodle no devolvió un token.", d.errorcode ?? "login");
  return d.token;
}

/** Comprueba un token y devuelve el usuario y el sitio. */
export async function comprobarToken(url, token) {
  const res = await fetch(`${url.replace(/\/+$/, "")}/webservice/rest/server.php`, {
    method: "POST",
    body: new URLSearchParams({ wstoken: token, wsfunction: "core_webservice_get_site_info", moodlewsrestformat: "json" }),
  });
  const d = await res.json().catch(() => ({}));
  if (!d.userid) throw new MoodleError(`El token no funciona: ${d.message ?? "respuesta inválida"}`, d.errorcode ?? "token");
  return { userid: d.userid, fullname: d.fullname, sitename: d.sitename };
}

// ------------------------------------------------------------------ persistencia

/** Nombre de la variable del token para un sitio ("principal" → MOODLE_TOKEN; "inst" → MOODLE_TOKEN_INST). */
export function claveToken(sufijo) {
  return sufijo ? `MOODLE_TOKEN_${sufijo}` : "MOODLE_TOKEN";
}

export function crearPersistencia(env = process.env) {
  if (env.RENDER_API_KEY && env.RENDER_SERVICE_ID) {
    const api = (ruta, init) =>
      fetch(`https://api.render.com/v1/services/${env.RENDER_SERVICE_ID}${ruta}`, {
        ...init,
        headers: { Authorization: `Bearer ${env.RENDER_API_KEY}`, Accept: "application/json", "Content-Type": "application/json" },
      });
    return {
      tipo: "render",
      async guardar(variable, valor) {
        const r = await api(`/env-vars/${variable}`, { method: "PUT", body: JSON.stringify({ value: valor }) });
        if (!r.ok) throw new MoodleError(`Render no guardó la variable (HTTP ${r.status}). Revisa RENDER_API_KEY.`, "persistencia");
        const d = await api("/deploys", { method: "POST", body: JSON.stringify({ clearCache: "do_not_clear" }) });
        return d.ok
          ? "Guardado en Render; se está redesplegando (1–3 min). Mientras tanto ya funciona con el token nuevo."
          : "Guardado en Render, pero no se pudo iniciar el redeploy: hazlo desde el panel para que quede permanente.";
      },
      async cargar() {
        return {};
      },
    };
  }
  if (env.MOODLE_DATOS) {
    const ruta = join(env.MOODLE_DATOS, "token.json");
    return {
      tipo: "archivo",
      async guardar(variable, valor) {
        await mkdir(env.MOODLE_DATOS, { recursive: true });
        let actual = {};
        try {
          actual = JSON.parse(await readFile(ruta, "utf8"));
        } catch {}
        actual[variable] = valor;
        actual.actualizado = new Date().toISOString();
        await writeFile(ruta, JSON.stringify(actual, null, 2));
        await chmod(ruta, 0o600).catch(() => {});
        return `Guardado en ${ruta}.`;
      },
      async cargar() {
        try {
          const d = JSON.parse(await readFile(ruta, "utf8"));
          delete d.actualizado;
          return d;
        } catch {
          return {};
        }
      },
    };
  }
  return {
    tipo: "memoria",
    async guardar() {
      return "⚠ Solo en memoria: se perderá si el servidor se reinicia. Configura RENDER_API_KEY (Render) o MOODLE_DATOS para guardarlo.";
    },
    async cargar() {
      return {};
    },
  };
}
