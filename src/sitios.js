// Varios Moodle a la vez (p. ej. universidad e instituto). Un sitio activo por vez.
//
// En el .env (o variables de entorno):
//   MOODLE_URL / MOODLE_TOKEN / MOODLE_NOMBRE           → sitio principal (nombre por defecto "principal")
//   MOODLE_URL_<X> / MOODLE_TOKEN_<X> / MOODLE_NOMBRE_<X> → sitios adicionales (nombre por defecto <x>)
//   MOODLE_SITIO                                          → nombre del sitio activo al arrancar (opcional)

import { Moodle, MoodleError, normalizar } from "./moodle.js";

export function leerSitios(env = process.env) {
  const sitios = [];
  if (env.MOODLE_URL || env.MOODLE_TOKEN) sitios.push({ nombre: (env.MOODLE_NOMBRE || "principal").trim(), url: env.MOODLE_URL, token: env.MOODLE_TOKEN, sufijo: "" });
  for (const clave of Object.keys(env).sort()) {
    const m = clave.match(/^MOODLE_URL_([A-Z0-9]+)$/);
    if (!m) continue;
    const sufijo = m[1];
    sitios.push({ nombre: (env[`MOODLE_NOMBRE_${sufijo}`] || sufijo.toLowerCase()).trim(), url: env[clave], token: env[`MOODLE_TOKEN_${sufijo}`], sufijo });
  }
  const nombres = sitios.map((s) => normalizar(s.nombre));
  const repetido = nombres.find((n, i) => nombres.indexOf(n) !== i);
  if (repetido) throw new MoodleError(`Hay dos sitios Moodle con el nombre "${repetido}". Usa MOODLE_NOMBRE_<X> distintos.`, "config");
  return sitios;
}

export class Sitios {
  constructor(lista, { escritura = false, restringido = false, inicial } = {}) {
    this.lista = lista;
    this.escritura = escritura;
    this.restringido = restringido;
    this.instancias = new Map();
    this.alCambiar = [];
    this.anteriores = [];
    this.activo = lista.length ? (inicial ? this.buscar(inicial).nombre : lista[0].nombre) : null;
  }

  buscar(nombre) {
    const q = normalizar(String(nombre ?? ""));
    const s = this.lista.find((x) => normalizar(x.nombre) === q) ?? this.lista.find((x) => normalizar(x.nombre).includes(q));
    if (!s) throw new MoodleError(`No hay un sitio llamado "${nombre}". Sitios: ${this.lista.map((x) => x.nombre).join(", ") || "ninguno"}.`);
    return s;
  }

  /** Cliente del sitio activo (se crea la primera vez). */
  actual() {
    if (!this.activo) return new Moodle({ url: undefined, token: undefined }); // lanza el error de configuración
    if (!this.instancias.has(this.activo)) {
      const s = this.buscar(this.activo);
      this.instancias.set(this.activo, new Moodle({ url: s.url, token: s.token, escritura: this.escritura, restringido: this.restringido }));
    }
    return this.instancias.get(this.activo);
  }

  usar(nombre) {
    const s = this.buscar(nombre);
    if (s.nombre !== this.activo) {
      this.activo = s.nombre;
      for (const fn of this.alCambiar) fn(s);
    }
    return s;
  }

  /** Cambia el token de un sitio en caliente (p. ej. renovado desde la página Conectar Moodle). */
  cambiarToken(nombre, token) {
    const s = this.buscar(nombre);
    if (s.token) this.anteriores.push(s.token);
    s.token = token;
    s.actualizado = Date.now();
    this.instancias.delete(s.nombre);
    return s;
  }

  /** Todos los tokens (actuales y anteriores), para ocultarlos de cualquier salida. */
  tokens() {
    return [...this.lista.map((s) => s.token), ...this.anteriores].filter(Boolean);
  }
}
