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
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";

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

  const hostsPermitidos = (process.env.MOODLE_REMOTO_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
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
      "URL del conector (agrega delante tu dominio https, p. ej. el del túnel):",
      // La clave solo se imprime si es temporal: en Docker o en la nube los registros pueden guardarse.
      temporal ? `  https://<tu-dominio>${ruta}` : "  https://<tu-dominio>/mcp/<tu MOODLE_REMOTO_CLAVE>",
      "",
      temporal
        ? "⚠ Esta clave es TEMPORAL: cambia en cada arranque. Guarda una fija en MOODLE_REMOTO_CLAVE (npm run remoto -- --nueva-clave)."
        : "La URL contiene tu clave secreta: trátala como una contraseña.",
      "",
    ].join("\n"),
  );
  return { servidor, puerto: real.port, ruta, cerrar: () => new Promise((ok) => { clearInterval(limpieza); for (const s of sesiones.values()) s.transporte.close().catch(() => {}); servidor.close(() => ok()); }) };
}
