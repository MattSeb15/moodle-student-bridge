// Lectura de archivos de Moodle para el asistente (leer_archivo).
//
//  - PDF con texto: texto por páginas, con rango opcional ("6-10").
//  - PDF escaneado (páginas sin texto): cada página se devuelve como imagen para que el asistente la lea
//    con visión. Sin librerías de OCR: se toma la imagen de la página, se pasa a escala de grises, se
//    reduce y se codifica como PNG. Pocas páginas por llamada (MOODLE_PAGINAS_POR_LECTURA, 5 por defecto)
//    para no gastar tokens de más.
//  - Word (.docx): Markdown con títulos, listas y tablas (mammoth + turndown).
//  - PowerPoint y Excel: texto por diapositiva / tablas Markdown por hoja (moodle.js).
//  - HTML y texto plano: texto. Imágenes: tal cual (si no son enormes).

import { deflateSync } from "node:zlib";
import { extname } from "node:path";
import "./iteradores.js"; // antes de unpdf: Node 20 no trae el global Iterator
import { extractImages, extractText, getDocumentProxy, inspectPages } from "unpdf";
import mammoth from "mammoth";
import TurndownService from "turndown";
import { gfm } from "@joplin/turndown-plugin-gfm";
import { MoodleError, htmlATexto, textoOffice } from "./moodle.js";

export const MAX_TEXTO = 60_000;
export const PAGINAS_POR_DEFECTO = 5;
const MAX_PAGINAS_POR_LECTURA = 20;
const MAX_IMAGEN_BYTES = 5_000_000;
const LADO_MAXIMO = 1600; // px: legible para la visión del asistente sin desperdiciar tokens
const MAX_PNG_BYTES = 3_500_000;

const recortar = (t, nota = "") => (t.length > MAX_TEXTO ? `${t.slice(0, MAX_TEXTO)}\n\n[Recortado${nota}]` : t);

const TIPOS = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".html": "text/html",
  ".htm": "text/html",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".xml": "application/xml",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** Tipo MIME: el que dio el servidor si es útil; si no, por la extensión del nombre. */
export function tipoArchivo(nombre = "", tipoServidor = "") {
  const t = String(tipoServidor).split(";")[0].trim().toLowerCase();
  if (t && t !== "application/octet-stream" && t !== "application/force-download") return t;
  return TIPOS[extname(nombre).toLowerCase()] ?? "application/octet-stream";
}

/** Páginas que se leen por llamada en PDFs escaneados (configurable por el usuario). */
export function paginasPorLectura(env = process.env) {
  const n = Number.parseInt(env.MOODLE_PAGINAS_POR_LECTURA ?? "", 10);
  if (!Number.isFinite(n) || n < 1) return PAGINAS_POR_DEFECTO;
  return Math.min(n, MAX_PAGINAS_POR_LECTURA);
}

/** "6-10", "7", "3-" → { desde, hasta } dentro de 1..total. */
export function rangoPaginas(texto, total) {
  const m = String(texto ?? "").trim().match(/^(\d+)\s*(?:-\s*(\d*))?$/);
  if (!m) throw new MoodleError(`Rango de páginas no válido: "${texto}". Usa por ejemplo "6-10" o "7".`);
  const desde = Number(m[1]);
  const hasta = m[2] === undefined ? desde : m[2] === "" ? total : Number(m[2]);
  if (desde < 1 || hasta < desde) throw new MoodleError(`Rango de páginas no válido: "${texto}".`);
  if (desde > total) throw new MoodleError(`El PDF tiene ${total} páginas; no existe la página ${desde}.`);
  return { desde, hasta: Math.min(hasta, total) };
}

// ------------------------------------------------------------------ PNG (sin dependencias)

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloquePng(tipo, datos) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, "latin1"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

/** Píxeles en escala de grises (1 byte por píxel) → PNG. */
export function pngGris(gris, ancho, alto) {
  const filas = Buffer.alloc((ancho + 1) * alto);
  for (let y = 0; y < alto; y++) {
    const o = y * (ancho + 1);
    filas[o] = 2; // filtro "Up": comprime mucho mejor las páginas de texto
    for (let x = 0; x < ancho; x++) {
      const v = gris[y * ancho + x];
      filas[o + 1 + x] = (v - (y ? gris[(y - 1) * ancho + x] : 0)) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 0; // escala de grises
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloquePng("IHDR", ihdr),
    bloquePng("IDAT", deflateSync(filas, { level: 9 })),
    bloquePng("IEND", Buffer.alloc(0)),
  ]);
}

/** RGBA → escala de grises reducida (promedio por bloques) para que el lado mayor no pase de `lado`. */
export function grisReducido(rgba, ancho, alto, lado = LADO_MAXIMO) {
  const f = Math.max(1, Math.max(ancho, alto) / lado);
  const w = Math.max(1, Math.round(ancho / f));
  const h = Math.max(1, Math.round(alto / f));
  const salida = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * f);
    const y1 = Math.max(y0 + 1, Math.min(alto, Math.floor((y + 1) * f)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * f);
      const x1 = Math.max(x0 + 1, Math.min(ancho, Math.floor((x + 1) * f)));
      let suma = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * ancho + xx) * 4;
          // Lo transparente cuenta como papel blanco.
          const a = rgba[i + 3] / 255;
          suma += (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a);
          n++;
        }
      salida[y * w + x] = Math.round(suma / n);
    }
  }
  return { gris: salida, ancho: w, alto: h };
}

/** Imagen principal de una página escaneada → PNG en grises listo para el asistente, o null. */
async function imagenDePagina(pdf, numero) {
  const imgs = (await extractImages(pdf, numero)).filter((i) => i.width * i.height >= 10_000);
  if (!imgs.length) return null;
  const img = imgs.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
  for (const lado of [LADO_MAXIMO, 1200, 900]) {
    const r = grisReducido(img.data, img.width, img.height, lado);
    const png = pngGris(r.gris, r.ancho, r.alto);
    if (png.length <= MAX_PNG_BYTES) return png;
  }
  return null;
}

// ------------------------------------------------------------------ PDF

/** Páginas sin texto visible y cubiertas por imágenes: escaneadas. */
const esEscaneada = (p) => p.textLength - p.invisibleTextLength < 20 && p.imageCount > 0 && p.imageCoverage > 0.3;

/**
 * Lee un PDF. Con `paginas` solo ese rango. Sin rango: todo el texto (hasta MAX_TEXTO) y, si hay páginas
 * escaneadas, como mucho `porLectura` de ellas como imágenes.
 */
export async function leerPdf(datos, { paginas, porLectura = PAGINAS_POR_DEFECTO } = {}) {
  const pdf = await getDocumentProxy(new Uint8Array(datos));
  const { totalPages: total, text } = await extractText(pdf, { mergePages: false });
  let inspeccion = [];
  try {
    inspeccion = (await inspectPages(pdf)).pages;
  } catch {
    // Sin inspección se trata como PDF de texto.
  }
  const escaneadas = new Set(inspeccion.flatMap((p, i) => (esEscaneada(p) && !text[i]?.trim() ? [i + 1] : [])));
  const r = paginas ? rangoPaginas(paginas, total) : { desde: 1, hasta: total };

  const partes = [];
  const imagenes = [];
  let ultima = r.desde - 1;
  let largo = 0;
  let porEscaneo = false;
  let porTexto = false;
  for (let n = r.desde; n <= r.hasta; n++) {
    if (escaneadas.has(n)) {
      if (imagenes.length >= porLectura) {
        porEscaneo = true;
        break;
      }
      const png = await imagenDePagina(pdf, n);
      if (png) {
        imagenes.push({ pagina: n, data: png.toString("base64"), mimeType: "image/png" });
        partes.push(`--- Página ${n} (escaneada: va como imagen) ---`);
      } else partes.push(`--- Página ${n} ---\n(escaneada, pero no se pudo extraer su imagen)`);
    } else {
      const t = (text[n - 1] ?? "").trim();
      if (largo + t.length > MAX_TEXTO && n > r.desde) {
        porTexto = true;
        break;
      }
      partes.push(`--- Página ${n} ---\n${t || "(sin texto)"}`);
      largo += t.length;
    }
    ultima = n;
  }

  const cab = [`PDF de ${total} página${total === 1 ? "" : "s"}${ultima >= r.desde ? ` · mostradas ${r.desde}–${ultima}` : ""}.`];
  if (escaneadas.size) cab.push(`${escaneadas.size === total ? "Es un PDF escaneado" : `${escaneadas.size} página(s) escaneada(s)`}: esas páginas van como imágenes (máx. ${porLectura} por llamada); léelas tú directamente.`);
  if (ultima < r.hasta) {
    const siguiente = `${ultima + 1}-${Math.min(r.hasta, ultima + (porEscaneo ? porLectura : 10))}`;
    cab.push(`Faltan páginas${porEscaneo ? " escaneadas" : porTexto ? " (límite de texto por llamada)" : ""}. Si hacen falta para responder, vuelve a llamar con paginas: "${siguiente}"; si no, no las pidas.`);
  }
  const cuerpo = recortar(partes.join("\n\n"));
  return { texto: `${cab.join("\n")}\n\n${cuerpo}`, imagenes };
}

// ------------------------------------------------------------------ Word

let turndown;
function htmlAMarkdown(html) {
  if (!turndown) {
    turndown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced" });
    turndown.use(gfm);
    turndown.addRule("imagenes", { filter: "img", replacement: (_, n) => `[imagen${n.getAttribute("alt") ? `: ${n.getAttribute("alt")}` : ""}]` });
  }
  return turndown.turndown(html).replace(/\n{3,}/g, "\n\n").trim();
}

/** .docx → Markdown (títulos, listas, negritas y tablas). Las imágenes se omiten (no se incrustan). */
export async function docxAMarkdown(datos) {
  const { value } = await mammoth.convertToHtml(
    { buffer: Buffer.from(datos) },
    { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) },
  );
  // Word casi nunca marca el encabezado de una tabla: la primera fila hace de encabezado.
  const html = value.replace(/<table>([\s\S]*?)<\/table>/g, (t, cuerpo) =>
    /<th[\s>]/.test(cuerpo) ? t : `<table>${cuerpo.replace(/<tr>([\s\S]*?)<\/tr>/, (_, fila) => `<tr>${fila.replace(/<td>/g, "<th>").replace(/<\/td>/g, "</th>")}</tr>`)}</table>`,
  );
  return htmlAMarkdown(html);
}

// ------------------------------------------------------------------ cualquier archivo

/**
 * Contenido legible de un archivo para el asistente: { texto, imagenes } o { soportado: false }.
 * `imagenes` va como bloques de imagen MCP (base64).
 */
export async function contenidoArchivo({ datos, nombre = "", tipo = "", paginas, porLectura = PAGINAS_POR_DEFECTO }) {
  const t = tipoArchivo(nombre, tipo);
  if (t.includes("pdf") || /\.pdf$/i.test(nombre)) return leerPdf(datos, { paginas, porLectura });
  if (paginas) throw new MoodleError("El rango de páginas solo sirve para PDFs.");

  if (/\.docx$/i.test(nombre) || t.includes("wordprocessingml")) {
    try {
      const md = await docxAMarkdown(datos);
      return { texto: md ? `Documento Word (Markdown).\n\n${recortar(md)}` : "Documento Word sin texto extraíble.", imagenes: [] };
    } catch {
      // Si mammoth no puede, se intenta la lectura simple de abajo.
    }
  }
  const office = textoOffice(datos, nombre);
  if (office) return { texto: office.texto ? `Documento ${office.tipo}.\n\n${recortar(office.texto)}` : `Documento ${office.tipo} sin texto extraíble.`, imagenes: [] };

  if (t.startsWith("image/")) {
    if (datos.length >= MAX_IMAGEN_BYTES) return { texto: `Imagen de ${(datos.length / 1048576).toFixed(1)} MB: es demasiado grande para mostrarla aquí.`, imagenes: [] };
    return { texto: "Imagen:", imagenes: [{ data: Buffer.from(datos).toString("base64"), mimeType: t }] };
  }
  if (t.startsWith("text/") || t.includes("json") || t.includes("xml")) {
    const s = Buffer.from(datos).toString("utf8");
    return { texto: recortar(t.includes("html") ? htmlATexto(s) : s), imagenes: [] };
  }
  return { soportado: false };
}
