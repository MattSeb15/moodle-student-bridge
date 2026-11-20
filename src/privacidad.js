// Modo anónimo (MOODLE_ANONIMO=1): los compañeros aparecen ante la IA como alias estables
// ("Estudiante-7KQ2"). Se reemplazan sus nombres (en varias formas) y correos en TODO texto que
// devuelvan las herramientas, incluidos foros y mensajes. Profesores y el propio usuario no cambian.

import { createHash } from "node:crypto";
import { esProfesor } from "./moodle.js";

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Alias estable para un usuario: no revela el nombre y no se puede revertir sin la semilla. */
export function aliasDe(userid, semilla) {
  const h = createHash("sha256").update(`${semilla}:${userid}`).digest();
  return `Estudiante-${Array.from(h.subarray(0, 4), (b) => ALFABETO[b % ALFABETO.length]).join("")}`;
}

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Formas en que suele aparecer un nombre: completo, nombre + apellido, apellido + nombre, correo. */
export function variantesNombre(u) {
  const v = new Set();
  const limpio = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const nombres = limpio(u.firstname).split(" ").filter(Boolean);
  const apellidos = limpio(u.lastname).split(" ").filter(Boolean);
  if (limpio(u.fullname)) v.add(limpio(u.fullname));
  if (nombres.length && apellidos.length) {
    v.add(`${nombres.join(" ")} ${apellidos.join(" ")}`);
    v.add(`${apellidos.join(" ")} ${nombres.join(" ")}`);
    v.add(`${nombres[0]} ${apellidos[0]}`);
    v.add(`${apellidos[0]} ${nombres[0]}`);
  }
  if (u.email) v.add(u.email);
  return [...v].filter((x) => x.split(" ").length >= 2 || x.includes("@")); // nunca una sola palabra suelta
}

export class Anonimizador {
  constructor({ activo = false, semilla = "" } = {}) {
    this.activo = activo;
    this.semilla = semilla;
    this.porAlias = new Map();
    this.reglas = [];
    this.listoHasta = 0;
  }

  /** Carga los compañeros de todos los cursos (cacheado 30 min). */
  async preparar(m) {
    if (!this.activo || Date.now() < this.listoHasta) return;
    const { userid } = await m.sitio();
    const cursos = await m.cursos();
    const gente = new Map();
    for (const c of cursos) {
      const us = await m.participantes(c.id).catch(() => []);
      for (const u of us) if (u.id !== userid && !esProfesor(u)) gente.set(u.id, u);
    }
    this.cargar([...gente.values()]);
    this.listoHasta = Date.now() + 30 * 60_000;
  }

  /** Construye las reglas de reemplazo (separado de preparar para poder probarlo sin red). */
  cargar(usuarios) {
    this.porAlias.clear();
    const pares = [];
    for (const u of usuarios) {
      const alias = aliasDe(u.id, this.semilla);
      this.porAlias.set(alias, { id: u.id, fullname: u.fullname });
      for (const variante of variantesNombre(u)) pares.push([variante, alias]);
    }
    pares.sort((a, b) => b[0].length - a[0].length); // primero las formas más largas
    this.reglas = pares.map(([variante, alias]) => [new RegExp(`(?<![\\p{L}\\p{N}])${escapar(variante)}(?![\\p{L}\\p{N}])`, "giu"), alias]);
  }

  aplicar(texto) {
    if (!this.activo || typeof texto !== "string" || !this.reglas.length) return texto;
    let t = texto;
    for (const [re, alias] of this.reglas) t = t.replace(re, alias);
    return t;
  }

  /** "Estudiante-7KQ2" → { id, fullname } (para escribirle a alguien por su alias). */
  resolver(texto) {
    if (!this.activo) return null;
    const m = String(texto).match(/Estudiante-([A-Z2-9]{4})/i);
    return m ? this.porAlias.get(`Estudiante-${m[1].toUpperCase()}`) ?? null : null;
  }
}
