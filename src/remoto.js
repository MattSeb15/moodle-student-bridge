// Modo remoto: servidor MCP por HTTP (Streamable HTTP) para usarlo desde claude.ai (web y móvil)
// como "conector personalizado". Pensado para UN estudiante: su token vive solo en este servidor.
//
// Seguridad:
//  - La URL lleva una clave secreta larga: https://tu-servidor/mcp/<MOODLE_REMOTO_CLAVE>
//    (los conectores de claude.ai no permiten cabeceras propias). Se compara en tiempo constante.
//    Cualquier otra ruta responde 404, igual que una clave incorrecta, sin dar pistas.
//  - Límite de peticiones por IP y de tamaño del cuerpo. Sesiones con caducidad por inactividad.
//  - Por defecto escucha solo en 127.0.0.1 (para usar con un túnel); en contenedores, HOST=0.0.0.0.
//  - Protección contra DNS rebinding si se define MOODLE_REMOTO_HOSTS.
//  - Nunca se registra la ruta (contiene la clave) ni el contenido de las peticiones.

import { createServer } from "node:http";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { extname } from "node:path";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { MAX_MEMORIA_SUBIDAS, disposicion, enlaces, urlPublica } from "./enlaces.js";
import { nombreSeguro } from "./estudio.js";

const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;

/** Página mínima, sin JavaScript ni recursos externos (CSP estricta). */
function pagina(titulo, cuerpo) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${escHtml(titulo)}</title><style>
body{font-family:system-ui,sans-serif;max-width:32rem;margin:2rem auto;padding:0 1rem;color:#1a1a1a;background:#fafafa}
h1{font-size:1.3rem}.caja{background:#fff;border:1px solid #ddd;border-radius:12px;padding:1rem 1.2rem}
.ok{color:#0a7a2f}.mal{color:#b00020}small{color:#555}button{font-size:1rem;padding:.7rem 1.2rem;border-radius:8px;border:0;background:#1f4fd6;color:#fff;margin-top:1rem}
input[type=file]{margin-top:.8rem;max-width:100%}li{margin:.2rem 0}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}.caja{background:#1c1c1c;border-color:#333}small{color:#aaa}}
</style></head><body><h1>${escHtml(titulo)}</h1><div class="caja">${cuerpo}</div><p><small>moodle-student-bridge · enlace temporal</small></p></body></html>`;
}

function enviarHtml(res, status, html) {
  if (res.headersSent) return;
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
  });
  res.end(html);
}

/** GET /d/<id>: entrega el archivo (lo pide a Moodle en el momento; el token no sale del servidor). */
async function servirDescarga(id, res, log) {
  const e = enlaces.tomarDescarga(id);
  if (!e) return enviarHtml(res, 404, pagina("Enlace no disponible", '<p class="mal">Este enlace caducó o ya se usó.</p><p>Pídele a Claude uno nuevo.</p>'));
  try {
    const { nombre, tipo, datos } = await e.generar();
    res.writeHead(200, {
      "Content-Type": tipo || "application/octet-stream",
      "Content-Length": datos.length,
      "Content-Disposition": disposicion(nombre),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    res.end(datos);
  } catch (err) {
    log(`[remoto] descarga falló: ${err.message}`);
    enviarHtml(res, 502, pagina("No se pudo descargar", `<p class="mal">${escHtml(err.message)}</p>`));
  }
}

function formularioSubida(id, e, aviso = "") {
  const r = e.reglas;
  const tipos = r.extensiones ? r.extensiones.join(", ") : "cualquiera";
  return pagina(
    `Subir archivo · ${r.tarea}`,
    `${aviso}<p><b>${escHtml(r.tarea)}</b><br><small>${escHtml(r.curso)}</small></p>
<ul><li>Tipos permitidos: <b>${escHtml(tipos)}</b></li><li>Tamaño máximo: <b>${mb(r.maxBytes)}</b> por archivo</li><li>Archivos: hasta <b>${r.maxArchivos}</b></li></ul>
<form method="post" enctype="multipart/form-data" action="/subir/${escHtml(id)}">
<input type="file" name="archivo" required ${r.maxArchivos > 1 ? "multiple" : ""} ${r.extensiones ? `accept="${escHtml(r.extensiones.join(","))}"` : ""}>
<br><button type="submit">Subir</button></form>
<p><small>Subir NO entrega la tarea: después vuelve al chat; Claude te mostrará la vista previa y pedirá tu confirmación.</small></p>`,
  );
}

/** GET/POST /subir/<id>: página de subida desde el celular, con las reglas de la tarea. */
async function servirSubida(id, req, res) {
  const e = enlaces.verSubida(id);
  if (!e) return enviarHtml(res, 404, pagina("Enlace no disponible", '<p class="mal">Este enlace de subida caducó o no existe.</p><p>Pídele a Claude uno nuevo.</p>'));
  if (e.cerrada)
    return enviarHtml(res, 200, pagina("Archivo recibido", `<p class="ok">✔ Ya recibimos: ${e.archivos.map((f) => escHtml(f.nombre)).join(", ")}</p><p>Vuelve al chat y dile a Claude que ya lo subiste.</p>`));
  if (req.method === "GET") return enviarHtml(res, 200, formularioSubida(id, e));
  if (req.method !== "POST") return enviarHtml(res, 405, pagina("Método no permitido", ""));

  const r = e.reglas;
  const limite = r.maxBytes * r.maxArchivos + 1048576;
  const largo = Number(req.headers["content-length"] ?? NaN);
  if (!Number.isFinite(largo) || largo > limite) return enviarHtml(res, 413, formularioSubida(id, e, `<p class="mal">El archivo supera el máximo permitido (${mb(r.maxBytes)}).</p>`));
  if (enlaces.memoriaSubidas() + largo > MAX_MEMORIA_SUBIDAS) return enviarHtml(res, 503, formularioSubida(id, e, '<p class="mal">El servidor está ocupado con otras subidas. Inténtalo en unos minutos.</p>'));

  let form;
  try {
    form = await new Request("http://local/subir", { method: "POST", headers: { "content-type": req.headers["content-type"] ?? "" }, body: req, duplex: "half" }).formData();
  } catch {
    return enviarHtml(res, 400, formularioSubida(id, e, '<p class="mal">No se pudo leer el archivo. Inténtalo de nuevo.</p>'));
  }
  const archivos = form.getAll("archivo").filter((f) => typeof f === "object" && f.size > 0);
  const problemas = [];
  if (!archivos.length) problemas.push("No elegiste ningún archivo (o está vacío).");
  if (archivos.length > r.maxArchivos) problemas.push(`Solo se permite${r.maxArchivos > 1 ? `n ${r.maxArchivos} archivos` : " 1 archivo"}.`);
  const recibidos = [];
  for (const f of archivos) {
    const nombre = nombreSeguro(f.name || "archivo");
    const ext = extname(nombre).toLowerCase();
    if (f.size > r.maxBytes) problemas.push(`${nombre}: pesa ${mb(f.size)} y el máximo es ${mb(r.maxBytes)}.`);
    if (r.extensiones && !r.extensiones.includes(ext)) problemas.push(`${nombre}: el tipo ${ext || "(sin extensión)"} no está permitido.`);
    recibidos.push({ nombre, tamano: f.size, datos: Buffer.from(await f.arrayBuffer()) });
  }
  if (problemas.length) return enviarHtml(res, 400, formularioSubida(id, e, `<p class="mal">${problemas.map(escHtml).join("<br>")}</p>`));
  e.archivos = recibidos;
  e.cerrada = true;
  e.recibido = Date.now();
  return enviarHtml(
    res,
    200,
    pagina("Archivo recibido", `<p class="ok">✔ Recibido: ${recibidos.map((f) => `${escHtml(f.nombre)} (${mb(f.tamano)})`).join(", ")}</p><p>Vuelve al chat y dile a Claude que ya lo subiste. <b>Todavía no se entregó.</b></p>`),
  );
}

const MAX_CUERPO = 1024 * 1024; // 1 MB
const INACTIVIDAD_MS = 30 * 60_000;

export function claveValida(clave) {
  return typeof clave === "string" && clave.length >= 32 && /^[A-Za-z0-9_-]+$/.test(clave);
}

export function generarClave() {
  return randomBytes(32).toString("base64url");
}

/** Compara en tiempo constante (no revela cuántos caracteres coinciden). */
export function mismaClave(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Límite simple de peticiones por IP (ventana deslizante de 1 minuto). */
export function crearLimitador(maxPorMinuto = 120, ahora = () => Date.now()) {
  const marcas = new Map();
  return (ip) => {
    const t = ahora();
    const lista = (marcas.get(ip) ?? []).filter((x) => t - x < 60_000);
    lista.push(t);
    marcas.set(ip, lista);
    if (marcas.size > 10_000) marcas.clear();
    return lista.length <= maxPorMinuto;
  };
}

function leerCuerpo(req) {
  return new Promise((ok, mal) => {
    let tam = 0;
    const partes = [];
    req.on("data", (c) => {
      tam += c.length;
      if (tam > MAX_CUERPO) {
        mal(Object.assign(new Error("cuerpo demasiado grande"), { status: 413 }));
        req.destroy();
      } else partes.push(c);
    });
    req.on("end", () => {
      if (!partes.length) return ok(undefined);
      try {
        ok(JSON.parse(Buffer.concat(partes).toString("utf8")));
      } catch {
        mal(Object.assign(new Error("JSON inválido"), { status: 400 }));
      }
    });
    req.on("error", mal);
  });
}

const responder = (res, status, cuerpo, tipo = "text/plain; charset=utf-8") => {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": tipo, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  res.end(cuerpo);
};

/**
 * Arranca el servidor HTTP.
 * @param crearServidor  () => McpServer   (uno nuevo por sesión)
 */
export async function iniciarRemoto(crearServidor, { escritura = false, puerto, host, clave, silencioso = false } = {}) {
  puerto = Number(puerto ?? process.env.PORT ?? process.env.MOODLE_REMOTO_PUERTO ?? 3000);
  host = host ?? process.env.HOST ?? process.env.MOODLE_REMOTO_HOST ?? "127.0.0.1";
  clave = clave ?? process.env.MOODLE_REMOTO_CLAVE;
  const log = (...a) => !silencioso && console.error(...a);

  let temporal = false;
  if (!claveValida(clave)) {
    if (clave) throw new Error("MOODLE_REMOTO_CLAVE debe tener al menos 32 caracteres (letras, números, - o _). Genera una con: npm run remoto -- --nueva-clave");
    clave = generarClave();
    temporal = true;
  }

  // Anti DNS rebinding: hosts explícitos o, si no, el de la URL pública detectada (Render, Railway, Fly).
  const publica = urlPublica();
  const hostsPermitidos = (process.env.MOODLE_REMOTO_HOSTS || (publica && !process.env.MOODLE_REMOTO_URL_PUBLICA ? new URL(publica).hostname : ""))
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const permitido = crearLimitador(Number(process.env.MOODLE_REMOTO_LIMITE ?? 120));
  const sesiones = new Map(); // id → { transporte, ultimo }
  const ruta = `/mcp/${clave}`;

  const limpieza = setInterval(() => {
    const t = Date.now();
    for (const [id, s] of sesiones) if (t - s.ultimo > INACTIVIDAD_MS) s.transporte.close().catch(() => {});
  }, 60_000);
  limpieza.unref();

  const servidor = createServer(async (req, res) => {
    const ip = req.socket.remoteAddress ?? "?";
    try {
      const url = new URL(req.url ?? "/", "http://x");
      if (url.pathname === "/salud") return responder(res, 200, "ok");
      if (!permitido(ip)) return responder(res, 429, "Demasiadas peticiones");
      // Enlaces temporales: el identificador aleatorio del enlace es su propia credencial.
      const enlace = url.pathname.match(/^\/(d|subir)\/([A-Za-z0-9_-]{24})$/);
      if (enlace) return enlace[1] === "d" ? await servirDescarga(enlace[2], res, log) : await servirSubida(enlace[2], req, res);
      if (!mismaClave(url.pathname, ruta)) return responder(res, 404, "No encontrado");
      if (hostsPermitidos.length && !hostsPermitidos.includes(String(req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "")))
        return responder(res, 403, "Host no permitido");

      const idSesion = req.headers["mcp-session-id"];
      const cuerpo = req.method === "POST" ? await leerCuerpo(req) : undefined;
      let sesion = idSesion ? sesiones.get(String(idSesion)) : undefined;

      if (!sesion) {
        if (req.method !== "POST" || !isInitializeRequest(cuerpo)) {
          return responder(res, idSesion ? 404 : 400, JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: idSesion ? "Sesión no encontrada o caducada" : "Falta la inicialización" }, id: null }), "application/json");
        }
        const transporte = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => sesiones.set(id, { transporte, ultimo: Date.now() }),
        });
        transporte.onclose = () => transporte.sessionId && sesiones.delete(transporte.sessionId);
        await crearServidor().connect(transporte);
        return await transporte.handleRequest(req, res, cuerpo);
      }
      sesion.ultimo = Date.now();
      await sesion.transporte.handleRequest(req, res, cuerpo);
    } catch (e) {
      log(`[remoto] error ${e.status ?? 500}: ${e.message}`);
      responder(res, e.status ?? 500, e.status ? e.message : "Error interno");
    }
  });

  await new Promise((ok, mal) => {
    servidor.once("error", mal);
    servidor.listen(puerto, host, ok);
  });
  const real = servidor.address();
  log(
    [
      "",
      `moodle-student-bridge · modo remoto escuchando en http://${host}:${real.port}`,
      `Modo: ${escritura ? "lectura + ESCRITURA (con confirmación)" : "solo lectura"}`,
      "",
      publica ? "URL del conector:" : "URL del conector (agrega delante tu dominio https, p. ej. el del túnel):",
      // La clave solo se imprime si es temporal: en Docker o en la nube los registros pueden guardarse.
      `  ${publica || "https://<tu-dominio>"}${temporal ? ruta : "/mcp/<tu MOODLE_REMOTO_CLAVE>"}`,
      publica ? `Enlaces de archivos: ${publica}/d/… y ${publica}/subir/…` : "Para enlaces de archivos configura MOODLE_REMOTO_URL_PUBLICA.",
      "",
      temporal
        ? "⚠ Esta clave es TEMPORAL: cambia en cada arranque. Guarda una fija en MOODLE_REMOTO_CLAVE (npm run remoto -- --nueva-clave)."
        : "La URL contiene tu clave secreta: trátala como una contraseña.",
      "",
    ].join("\n"),
  );
  return { servidor, puerto: real.port, ruta, cerrar: () => new Promise((ok) => { clearInterval(limpieza); for (const s of sesiones.values()) s.transporte.close().catch(() => {}); servidor.close(() => ok()); }) };
}
