// Enlaces temporales del modo remoto: descargas (archivo, ZIP, .ics) y la página "Conectar Moodle".
//
// - Cada enlace tiene un identificador aleatorio de 144 bits (imposible de adivinar), caduca y tiene
//   un número máximo de usos. El token de Moodle NUNCA aparece en el enlace: el servidor descarga de
//   Moodle y entrega el archivo.
// - Las entregas NO pasan por aquí: el estudiante sube su archivo en la propia página de Moodle.

import { randomBytes } from "node:crypto";
import { MoodleError } from "./moodle.js";

export const DESCARGA_TTL_MS = 15 * 60_000;
const MAX_ENLACES = 500;

export const nuevoId = () => randomBytes(18).toString("base64url");

/**
 * Dirección pública del servidor. MOODLE_REMOTO_URL_PUBLICA tiene prioridad; si no está, se detecta
 * en plataformas conocidas (Render, Railway, Fly.io) para no tener que configurarla a mano.
 */
export function urlPublica(env = process.env) {
  const candidata =
    env.MOODLE_REMOTO_URL_PUBLICA ||
    env.RENDER_EXTERNAL_URL ||
    (env.RAILWAY_PUBLIC_DOMAIN && `https://${env.RAILWAY_PUBLIC_DOMAIN}`) ||
    (env.FLY_APP_NAME && `https://${env.FLY_APP_NAME}.fly.dev`) ||
    "";
  return candidata.replace(/\/+$/, "");
}

export class Enlaces {
  constructor(ahora = () => Date.now()) {
    this.ahora = ahora;
    this.mapa = new Map();
  }

  baseUrl() {
    const b = urlPublica();
    if (!/^https?:\/\/[^/]+/.test(b))
      throw new MoodleError("Falta MOODLE_REMOTO_URL_PUBLICA (la dirección https de tu servidor, p. ej. https://mi-moodle.onrender.com) para crear enlaces.", "config");
    return b;
  }

  limpiar() {
    const t = this.ahora();
    for (const [id, e] of this.mapa) if (e.expira < t || e.usos <= 0) this.mapa.delete(id);
  }

  _guardar(entrada) {
    this.limpiar();
    if (this.mapa.size >= MAX_ENLACES) throw new MoodleError("Hay demasiados enlaces activos; espera unos minutos.", "limite");
    const id = nuevoId();
    this.mapa.set(id, entrada);
    return id;
  }

  /**
   * Enlace de descarga. `generar` se ejecuta al abrirlo y devuelve { nombre, tipo, datos }.
   * Por defecto de un solo uso.
   */
  descarga(generar, { nombre, usos = 1, ttl = DESCARGA_TTL_MS } = {}) {
    const id = this._guardar({ clase: "descarga", generar, nombre, usos, expira: this.ahora() + ttl });
    return { id, url: `${this.baseUrl()}/d/${id}`, expira: this.ahora() + ttl };
  }

  /** Toma un enlace de descarga (consume un uso). */
  tomarDescarga(id) {
    this.limpiar();
    const e = this.mapa.get(id);
    if (!e || e.clase !== "descarga") return null;
    e.usos--;
    return e;
  }

  /** Enlace de un solo uso a la página "Conectar Moodle" (renovar el token). */
  conectar(datos, { ttl = DESCARGA_TTL_MS } = {}) {
    const id = this._guardar({ clase: "conectar", ...datos, usos: 1, expira: this.ahora() + ttl });
    return { id, url: `${this.baseUrl()}/conectar/${id}`, expira: this.ahora() + ttl };
  }

  verConectar(id) {
    this.limpiar();
    const e = this.mapa.get(id);
    return e?.clase === "conectar" ? e : null;
  }

  borrar(id) {
    this.mapa.delete(id);
  }
}

/** Almacén compartido por todas las sesiones del servidor remoto. */
export const enlaces = new Enlaces();

/** Content-Disposition seguro para cualquier nombre (RFC 6266 / 5987). */
export function disposicion(nombre = "archivo") {
  const ascii = nombre.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;
}
