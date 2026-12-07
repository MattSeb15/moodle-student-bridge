// Widgets (MCP Apps): vistas interactivas que algunos clientes (Claude, ChatGPT, VS Code…) muestran
// dentro del chat. Cada herramienta con widget sigue devolviendo su texto de siempre, así que los
// clientes sin MCP Apps no pierden nada; el widget solo recibe además `structuredContent`.
//
//  - Sin peticiones de red desde el widget (CSP vacía): todo llega en el resultado de la herramienta.
//  - Los enlaces se abren con `openLink` del cliente (el estudiante entra a Moodle con su sesión).
//  - Ningún widget toca cuestionarios: solo se muestran fechas, como en el texto.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { RESOURCE_MIME_TYPE, RESOURCE_URI_META_KEY, registerAppResource } from "@modelcontextprotocol/ext-apps/server";
import { htmlATexto } from "./moodle.js";

export const UI = Object.fromEntries(
  ["vencimientos", "notas", "cursos", "calendario", "participantes", "calificaciones", "tarea", "asistencia", "inicio", "atrasados", "curso", "mensajes", "conversacion", "anuncios", "discusion", "notificaciones", "grupos", "previa", "archivos", "resultado"].map((c) => [c, `ui://moodle-student-bridge/${c}.html`]),
);

/** `_meta` de una herramienta con widget (clave nueva y la antigua, para clientes que aún la usan). */
export function metaUi(clave) {
  const uri = UI[clave];
  if (!uri) throw new Error(`Widget desconocido: ${clave}`);
  return { ui: { resourceUri: uri }, [RESOURCE_URI_META_KEY]: uri };
}

/** Aplica `fn` a cada texto de un objeto (para quitar el token o anonimizar también los datos del widget). */
export function sanear(valor, fn) {
  if (typeof valor === "string") return fn(valor);
  if (Array.isArray(valor)) return valor.map((v) => sanear(v, fn));
  if (valor && typeof valor === "object") return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, sanear(v, fn)]));
  return valor;
}

// ------------------------------------------------------------------ datos

const MAX_RETRO = 4000;
const limpio = (html) => (html ? htmlATexto(html).trim().slice(0, MAX_RETRO) || null : null);
const valor = (t) => {
  const v = htmlATexto(t ?? "").trim();
  return v && v !== "-" ? v : null;
};

/** Enlace de un archivo de Moodle que se abre con la sesión del navegador (sin token). */
export const enlaceNavegador = (fileurl) => (fileurl ? fileurl.replace("/webservice/pluginfile.php", "/pluginfile.php").replace(/[?&]token=[^&]*/g, "") : null);

/**
 * Árbol del libro de calificaciones (gradereport_user_get_grade_items) como en el informe de Moodle:
 * categorías con sus actividades y su total. Las categorías traen `iteminstance` = id de la categoría y
 * `parentcategoryid`; las actividades, `categoryid`. El orden de Moodle ya es el del informe.
 */
export function arbolNotas(items, urlMoodle) {
  const cats = new Map();
  const raiz = { tipo: "categoria", nombre: null, hijos: [], total: null };
  let idRaiz = null;
  for (const i of items) {
    if (i.itemtype === "category") cats.set(i.iteminstance, { tipo: "categoria", nombre: i.itemname || "Categoría", padre: i.parentcategoryid ?? null, hijos: [], total: null, puesto: false });
    if (i.itemtype === "course") idRaiz = i.iteminstance;
  }
  const nodo = (id) => (id == null || id === idRaiz || !cats.has(id) ? raiz : cats.get(id));
  const colocar = (id) => {
    const n = nodo(id);
    if (n === raiz || n.puesto) return n;
    n.puesto = true;
    colocar(n.padre).hijos.push(n);
    return n;
  };
  const cifras = (i) => ({
    ponderacion: valor(i.weightformatted),
    nota: valor(i.gradeformatted),
    rango: valor(i.rangeformatted),
    porcentaje: valor(i.percentageformatted),
  });
  let total = null;
  for (const i of items) {
    if (i.itemtype === "course") total = cifras(i);
    else if (i.itemtype === "category") colocar(i.iteminstance).total = cifras(i);
    else
      colocar(i.categoryid).hijos.push({
        tipo: "item",
        nombre: i.itemname || "(sin nombre)",
        modulo: i.itemmodule ?? null,
        ...cifras(i),
        retro: limpio(i.feedback),
        url: i.cmid && i.itemmodule ? `${urlMoodle}/mod/${i.itemmodule}/view.php?id=${i.cmid}` : null,
      });
  }
  const sinInternos = (n) => (n.tipo === "categoria" ? { tipo: n.tipo, nombre: n.nombre, total: n.total, hijos: n.hijos.map(sinInternos) } : n);
  return { total, arbol: raiz.hijos.map(sinInternos) };
}

/**
 * Vista previa de una acción preparar_*: convierte el resumen de texto en bloques para el widget.
 * No incluye el código de confirmación: la confirmación sigue pasando por el chat.
 */
export function vistaPrevia(texto) {
  const lineas = String(texto).split("\n");
  const d = { titulo: null, filas: [], bloques: [], notas: [], listo: /Código de confirmación:/.test(texto) };
  let bloque = null;
  let campo = null;
  for (const l of lineas) {
    if (/^Código de confirmación:|^NO se ha hecho ningún cambio|^No se generó código/.test(l)) { bloque = null; campo = null; continue; }
    if (!d.titulo && /^# /.test(l)) { d.titulo = l.slice(2).trim(); continue; }
    if (!d.titulo && /^⛔/.test(l)) { d.titulo = "No se puede hacer"; d.bloques.push({ tipo: "bloqueo", titulo: null, items: [l.replace(/^⛔\s*/, "")] }); continue; }
    const cab = l.match(/^\s*(⚠|⛔)?\s*([^:]{2,40}):\s*$/);
    if (cab && (cab[1] || /Quedará así/.test(cab[2]))) {
      bloque = { tipo: cab[1] === "⛔" ? "bloqueo" : cab[1] === "⚠" ? "aviso" : "lista", titulo: cab[2].trim(), items: [] };
      d.bloques.push(bloque);
      campo = null;
      continue;
    }
    if (bloque && /^- /.test(l)) { bloque.items.push(l.slice(2).replace(/^(⚠|⛔)\s*/, "")); continue; }
    const kv = l.match(/^([A-ZÁÉÍÓÚÑ][^:]{1,30}):\s?(.*)$/);
    if (kv && !/^https?$/i.test(kv[1])) {
      bloque = null;
      campo = [kv[1], kv[2]];
      d.filas.push(campo);
      continue;
    }
    if (!l.trim()) { if (campo && campo[1]) campo[1] += "\n"; continue; }
    const nota = l.replace(/^\s*⚠\s*/, "");
    if (campo && !/^\s*⚠/.test(l)) campo[1] += (campo[1] ? "\n" : "") + l;
    else if (/^\s*⚠/.test(l)) d.notas.push(nota);
    else d.notas.push(l);
  }
  for (const f of d.filas) f[1] = f[1].trim();
  return d;
}

// ------------------------------------------------------------------ HTML

let biblioteca;
/**
 * La librería del lado del widget (clase App de @modelcontextprotocol/ext-apps, con sus dependencias)
 * se incrusta en el HTML: así no hace falta paso de compilación ni permitir dominios externos en la CSP.
 */
function bibliotecaApp() {
  if (biblioteca) return biblioteca;
  const require = createRequire(import.meta.url);
  const ruta = require.resolve("@modelcontextprotocol/ext-apps/app-with-deps");
  const codigo = readFileSync(ruta, "utf8");
  const m = codigo.match(/export\s*\{([^}]*)\};?\s*$/);
  if (!m) throw new Error("No pude leer las exportaciones de ext-apps/app-with-deps");
  const exportados = Object.fromEntries(
    m[1].split(",").map((par) => {
      const [local, nombre] = par.trim().split(/\s+as\s+/);
      return [nombre ?? local, local];
    }),
  );
  const quiero = ["App", "applyDocumentTheme", "applyHostStyleVariables", "applyHostFonts"];
  const faltan = quiero.filter((n) => !exportados[n]);
  if (faltan.length) throw new Error(`ext-apps no exporta: ${faltan.join(", ")}`);
  biblioteca = `${codigo.slice(0, m.index)}\nconst MCPAPPS = { ${quiero.map((n) => `${n}: ${exportados[n]}`).join(", ")} };\n`;
  return biblioteca;
}

// Aspecto inspirado en Moodle (tema Boost: azul marino, tablas claras, filas de estado en verde),
// pero más legible: menos columnas, textos completos y colores según la urgencia o la nota.
const ESTILOS = `
:root {
  color-scheme: light;
  --fondo: #ffffff; --panel: #f5f6f8; --texto: #1d2125; --suave: #5f6872; --borde: #dee2e6;
  --primario: #1f3a8a; --primario-texto: #ffffff; --enlace: #1d4ed8;
  --exito: #d1e7dd; --exito-fuerte: #0f5132; --peligro: #f8d7da; --peligro-fuerte: #b02a37;
  --aviso: #fff3cd; --aviso-fuerte: #8a5a00; --info: #dbe7ff;
  --entregas: #e8590c; --examenes: #7048e8; --clases: #0c8599; --otros: #1c7ed6;
  --radio: 8px;
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --fondo: #1f2023; --panel: #2a2c30; --texto: #e8e9eb; --suave: #a4a9b0; --borde: #3d4046;
  --primario: #8fb0ff; --primario-texto: #10172a; --enlace: #9db8ff;
  --exito: #1e3a2b; --exito-fuerte: #8fd6a8; --peligro: #45242a; --peligro-fuerte: #ff9aa5;
  --aviso: #3f3417; --aviso-fuerte: #f2c66d; --info: #23304d;
}
* { box-sizing: border-box; }
body { margin: 0; padding: 8px; background: var(--fondo); color: var(--texto);
  font: 13.5px/1.4 var(--font-sans, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif); }
h1 { font-size: 15.5px; margin: 0; font-weight: 700; }
h2 { font-size: 13.5px; margin: 12px 0 4px; font-weight: 600; }
.cabecera { display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap; margin-bottom: 6px; }
.sub { color: var(--suave); font-size: 12px; }
.panel { background: var(--panel); border-radius: var(--radio); padding: 8px 10px; }
.vacio { padding: 14px; text-align: center; color: var(--suave); }
button, .boton { font: inherit; font-size: 12.5px; cursor: pointer; padding: 4px 10px; border-radius: 6px;
  border: 1px solid var(--borde); background: var(--fondo); color: var(--texto); white-space: nowrap; }
button.principal { background: var(--primario); color: var(--primario-texto); border-color: transparent; font-weight: 600; }
button.enlace { border: 0; background: none; padding: 0; color: var(--enlace); text-align: left; white-space: normal; font-size: inherit; }
button.enlace:hover { text-decoration: underline; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--primario); outline-offset: 2px; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.chips button[aria-pressed="true"] { background: var(--primario); color: var(--primario-texto); border-color: transparent; }
input[type="search"] { font: inherit; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--borde); background: var(--fondo); color: var(--texto); min-width: 0; }
.etiqueta { font-size: 10.5px; text-transform: uppercase; letter-spacing: .05em; color: var(--suave); }
.pastilla { display: inline-block; font-size: 11px; line-height: 1.5; padding: 0 6px; border-radius: 999px; background: var(--panel); white-space: nowrap; }
.pastilla.peligro { background: var(--peligro); color: var(--peligro-fuerte); }
.pastilla.aviso { background: var(--aviso); color: var(--aviso-fuerte); }
.pastilla.exito { background: var(--exito); color: var(--exito-fuerte); }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 12px; font-weight: 700; padding: 5px 8px; border-bottom: 2px solid var(--borde); }
td { padding: 5px 8px; border-bottom: 1px solid var(--borde); vertical-align: middle; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
details summary { cursor: pointer; color: var(--enlace); font-size: 13px; }
.texto { white-space: pre-wrap; overflow-wrap: anywhere; }
.avatar { width: 24px; height: 24px; border-radius: 50%; display: inline-grid; place-items: center; font-size: 10px; font-weight: 700;
  flex: none; color: #fff; }
.fila { display: flex; gap: 8px; align-items: center; }
.arriba > td { vertical-align: top; } .arriba.etiquetada > td.num { padding-top: 17px; } .arriba > td.num { padding-top: 6px; }
details.mas > summary { list-style: none; color: inherit; font-size: inherit; }
details.mas > summary::-webkit-details-marker { display: none; }
details.mas .vmas, details.mas .vmenos { color: var(--enlace); font-size: 12px; white-space: nowrap; }
details.mas[open] .previa, details.mas[open] .vmas, details.mas:not([open]) .vmenos { display: none; }
.rico { overflow-wrap: anywhere; }
.rico p { margin: 0 0 6px; } .rico p:last-child { margin-bottom: 0; }
.rico ul { margin: 0 0 6px; padding-left: 18px; }
.rico .tabla { overflow-x: auto; margin: 4px 0 6px; }
.rico table { width: auto; min-width: 50%; border: 1px solid var(--borde); font-size: 12.5px; }
.rico th, .rico td { border: 1px solid var(--borde); padding: 3px 8px; vertical-align: top; text-align: left; }
.rico th { background: var(--panel); font-weight: 600; }
@media (max-width: 560px) { .ancho { display: none; } body { padding: 8px; } }
`;

/** Código común: conecta con el cliente, aplica su tema y abre enlaces. */
const COMUN = `
const { App, applyDocumentTheme, applyHostFonts } = MCPAPPS;
const raiz = document.getElementById("raiz");
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const DIA = 86400;
const ahora = () => Math.floor(Date.now() / 1000);
const fechaLarga = (ts) => new Date(ts * 1000).toLocaleString("es", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fechaDia = (ts) => new Date(ts * 1000).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
const hora = (ts) => new Date(ts * 1000).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
function duracion(seg) {
  const s = Math.abs(seg);
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min";
  if (s < DIA) return Math.round(s / 3600) + " h";
  let d = Math.floor(s / DIA), h = Math.round((s % DIA) / 3600);
  if (h === 24) { d++; h = 0; }
  return d + (d === 1 ? " día" : " días") + (d < 3 && h ? " " + h + " h" : "");
}
const cuando = (ts) => (ts < ahora() ? "venció hace " + duracion(ahora() - ts) : "faltan " + duracion(ts - ahora()));
const hace = (ts) => (ts ? "hace " + duracion(ahora() - ts) : "nunca");
const boton = (url, texto, principal) => url ? '<button class="' + (principal ? "principal" : "") + '" data-url="' + esc(url) + '">' + texto + "</button>" : "";
const enlace = (url, texto) => url ? '<button class="enlace" data-url="' + esc(url) + '">' + esc(texto) + "</button>" : esc(texto);
function tono(texto) { let h = 0; for (const c of String(texto)) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; }
function iniciales(nombre) { return (String(nombre).match(/\\p{L}+/gu) ?? ["?"]).slice(0, 2).map((p) => p[0]).join("").toUpperCase(); }
function avatar(nombre) {
  const colores = ["#1f6feb", "#0f9d8a", "#7048e8", "#d9480f", "#c2255c", "#2f9e44", "#5c7cfa", "#e67700"];
  return '<span class="avatar" style="background:' + colores[tono(nombre) % colores.length] + '" aria-hidden="true">' + esc(iniciales(nombre)) + "</span>";
}
// Texto de Moodle (ya convertido de HTML) con formato: tablas "a | b |", listas "- " y enlaces.
function enlacesEn(t) {
  return esc(t).replace(/(https?:\\/\\/[^\\s<>()"']+)/g, (u) => '<button class="enlace" data-url="' + u + '">' + u + "</button>");
}
function rico(texto) {
  const lineas = String(texto ?? "").split("\\n");
  let html = "", parrafo = [], lista = [], filas = [];
  const cerrar = () => {
    if (parrafo.length) html += "<p>" + parrafo.map(enlacesEn).join("<br>") + "</p>";
    if (lista.length) html += "<ul>" + lista.map((l) => "<li>" + enlacesEn(l) + "</li>").join("") + "</ul>";
    if (filas.length) {
      const n = Math.max(...filas.map((f) => f.length));
      const celdas = (f, tag) => "<tr>" + Array.from({ length: n }, (_, i) => "<" + tag + ">" + enlacesEn(f[i] ?? "") + "</" + tag + ">").join("") + "</tr>";
      html += '<div class="tabla"><table>' + (filas.length > 1 ? "<thead>" + celdas(filas[0], "th") + "</thead>" : "") +
        "<tbody>" + filas.slice(filas.length > 1 ? 1 : 0).map((f) => celdas(f, "td")).join("") + "</tbody></table></div>";
    }
    parrafo = []; lista = []; filas = [];
  };
  for (const l of lineas) {
    if (/^\\|[\\s:|-]+\\|\\s*$/.test(l) && filas.length) {
      continue;
    } else if (/\\|\\s*$/.test(l) && /\\S/.test(l.replace(/\\|/g, ""))) {
      if (!filas.length) cerrar();
      filas.push(l.replace(/^\\s*\\|/, "").replace(/\\|\\s*$/, "").split("|").map((c) => c.trim()));
    } else if (/^\\s*\\|\\s*$/.test(l)) {
      continue;
    } else if (/^- /.test(l)) {
      if (!lista.length) cerrar();
      lista.push(l.slice(2));
    } else if (!l.trim()) {
      cerrar();
    } else {
      if (lista.length || filas.length) cerrar();
      parrafo.push(l);
    }
  }
  cerrar();
  return '<div class="rico">' + html + "</div>";
}
// Texto largo plegado: una vista previa de dos líneas y "Ver más" para leerlo completo (con tablas) aquí mismo.
function plano(texto) {
  return String(texto ?? "").split("\\n").filter((l) => !/^\\|[\\s:|-]+\\|$/.test(l)).join(" ").replace(/\\s*\\|\\s*/g, " · ").replace(/(\\s*·\\s*)+/g, " · ").replace(/^\\s*·\\s*|\\s*·\\s*$/g, "").replace(/([:.])\\s*·/g, "$1").replace(/\\s+/g, " ").trim();
}
function plegable(texto, limite = 160) {
  if (!texto) return "";
  const p = plano(texto);
  if (p.length <= limite && !/\\n|\\|/.test(texto)) return '<div class="sub">' + enlacesEn(texto) + "</div>";
  return '<details class="mas"><summary><span class="previa sub">' + esc(p.slice(0, limite)) + (p.length > limite ? "…" : "") + '</span> <span class="vmas">Ver más</span><span class="vmenos">Ver menos</span></summary>' +
    '<div class="panel" style="margin-top:4px">' + rico(texto) + "</div></details>";
}
const app = new App({ name: "moodle-student-bridge", version: "1" });
function tema(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}
async function abrir(url) {
  try { await app.openLink({ url }); } catch { window.open(url, "_blank", "noopener"); }
}
let datos = null;
raiz.addEventListener("click", (e) => {
  const b = e.target.closest("[data-url]");
  if (b) { e.preventDefault(); abrir(b.dataset.url); return; }
  const a = e.target.closest("[data-accion]");
  if (a && typeof accion === "function") accion(a.dataset.accion, a.dataset.valor, a);
});
raiz.addEventListener("input", (e) => { if (typeof alEscribir === "function") alEscribir(e.target); });
app.onhostcontextchanged = (ctx) => tema(ctx);
app.ontoolresult = (r) => {
  if (r.isError || !r.structuredContent) {
    raiz.innerHTML = '<div class="vacio texto">' + esc(r.content?.find((c) => c.type === "text")?.text ?? "Sin datos.") + "</div>";
    return;
  }
  datos = r.structuredContent;
  pintar();
};
if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) document.documentElement.dataset.theme = "dark";
app.connect().then(() => tema(app.getHostContext())).catch(() => {});
`;

/** Línea de tiempo de vencimientos, agrupada por día como en el bloque "Línea de tiempo" de Moodle. */
const VENCIMIENTOS = `
let filtro = "pendientes";
const ICONO = { Tarea: "📝", Cuestionario: "❓", Foro: "💬", Asistencia: "🏫" };
function accion(a, v) { if (a === "filtro") { filtro = v; pintar(); } }
function urgencia(e) {
  if (!e.pendiente) return ["exito", "hecho"];
  const d = e.vence - ahora();
  return [d < 0 || d < 2 * DIA ? "peligro" : d < 5 * DIA ? "aviso" : "", cuando(e.vence)];
}
function pintar() {
  const t = ahora();
  const lista = datos.eventos.filter((e) => filtro === "todo" || (filtro === "pendientes" ? e.pendiente : e.vence < t && e.pendiente));
  const pendientes = datos.eventos.filter((e) => e.pendiente && e.vence >= t).length;
  const vencidas = datos.eventos.filter((e) => e.pendiente && e.vence < t).length;
  const chip = (v, txt) => '<button data-accion="filtro" data-valor="' + v + '" aria-pressed="' + (filtro === v) + '">' + txt + "</button>";
  let html = '<div class="cabecera"><div><h1>Línea de tiempo</h1><div class="sub">' + pendientes + " por entregar en los próximos " +
    esc(datos.dias) + " días" + (vencidas ? " · " + vencidas + " vencidas" : "") + '</div></div><div class="chips">' +
    chip("pendientes", "Pendientes") + chip("vencidas", "Vencidas") + chip("todo", "Todo") + "</div></div>";
  if (!lista.length) html += '<div class="panel vacio">Nada por aquí. 🎉</div>';
  let dia = "";
  for (const e of lista) {
    const d = fechaDia(e.vence);
    if (d !== dia) { html += (dia ? "</table>" : "") + "<h2>" + esc(d) + "</h2><table>"; dia = d; }
    const [clase, estado] = urgencia(e);
    html += "<tr><td class=\\"num\\" style=\\"width:56px\\">" + esc(hora(e.vence)) + "</td><td>" +
      '<div class="fila"><span aria-hidden="true">' + (ICONO[e.tipo] ?? "📌") + "</span><div>" + enlace(e.url, e.nombre) +
      '<div class="sub">' + esc(e.tipo) + " · " + esc(e.curso) + "</div></div></div></td>" +
      '<td class="num"><span class="pastilla ' + clase + '">' + esc(estado) + "</span></td>" +
      '<td class="num">' + (e.entregar && e.pendiente ? boton(e.entregar, "📤 Entregar en Moodle", true) : e.pendiente && e.accion ? boton(e.url, esc(e.accion)) : "") + "</td></tr>";
  }
  raiz.innerHTML = html + (dia ? "</table>" : "");
}
`;

/** Resumen de notas: como el "Resumen de calificaciones" de Moodle, de la más baja a la más alta. */
const NOTAS = `
function pintar() {
  const conNota = datos.materias.filter((m) => m.num != null);
  const baja = conNota[0];
  let html = '<div class="cabecera"><div><h1>Resumen de calificaciones</h1><div class="sub">Total que muestra Moodle ahora; puede no incluir actividades sin calificar.</div></div>' +
    '<div class="panel" style="text-align:right"><div class="etiqueta">Promedio simple</div><strong style="font-size:17px">' +
    (datos.promedio != null ? esc(datos.promedio.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : "—") + '</strong><div class="sub">' + conNota.length + " de " + datos.materias.length + " con nota</div></div></div>";
  if (!datos.materias.length) { raiz.innerHTML = html + '<div class="panel vacio">No hay calificaciones visibles todavía.</div>'; return; }
  const puestos = datos.materias.some((m) => m.puesto);
  html += '<table><tr><th>Curso</th><th class="num">Calificación</th>' + (puestos ? '<th class="num ancho">Puesto</th>' : "") + "<th></th></tr>";
  for (const m of datos.materias) {
    html += "<tr><td>" + enlace(m.url, m.materia) + (m === baja ? ' <span class="pastilla peligro">la más baja</span>' : "") + "</td>" +
      '<td class="num"><strong>' + esc(m.nota ?? "—") + "</strong></td>" + (puestos ? '<td class="num ancho">' + esc(m.puesto ?? "") + "</td>" : "") +
      '<td class="num">' + boton(m.url, "Ver detalle") + "</td></tr>";
  }
  raiz.innerHTML = html + "</table>";
}
`;

/** Mis cursos: tarjetas con un dibujo geométrico de color, como la vista de tarjetas de Moodle. */
const CURSOS = `
let busqueda = "";
function alEscribir(el) { if (el.id === "buscar") { busqueda = el.value.toLowerCase(); pintarLista(); } }
function dibujo(id) {
  const colores = ["#74b9ff", "#0984e3", "#00b894", "#b2bec3", "#a29bfe", "#81ecec", "#6c5ce7", "#fdcb6e", "#fd79a8", "#55efc4"];
  const base = colores[tono("c" + id) % colores.length];
  let semilla = tono("s" + id) || 1;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
  let tri = "";
  for (let f = 0; f < 3; f++) for (let c = 0; c < 9; c++) {
    const x = c * 40 - (f % 2) * 20, y = f * 34;
    const arriba = (c + f) % 2 === 0;
    const p = arriba ? [x, y + 34, x + 20, y, x + 40, y + 34] : [x, y, x + 20, y + 34, x + 40, y];
    tri += '<polygon points="' + p.join(",") + '" fill="' + (azar() > .5 ? "#fff" : "#000") + '" fill-opacity="' + (0.04 + azar() * 0.14).toFixed(2) + '"/>';
  }
  return '<svg viewBox="0 0 320 100" preserveAspectRatio="xMidYMid slice" width="100%" height="52" aria-hidden="true" style="display:block;background:' + base + '">' + tri + "</svg>";
}
function pintar() {
  raiz.innerHTML = '<div class="cabecera"><div><h1>Mis cursos</h1><div class="sub">' + datos.cursos.length + ' cursos</div></div>' +
    '<input type="search" id="buscar" placeholder="Buscar curso" aria-label="Buscar curso"></div><div id="lista"></div>';
  pintarLista();
}
function pintarLista() {
  const lista = datos.cursos.filter((c) => !busqueda || (c.nombre + " " + c.corto).toLowerCase().includes(busqueda));
  document.getElementById("lista").innerHTML = lista.length
    ? '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px">' + lista.map((c) =>
        '<div class="panel" style="padding:0;overflow:hidden;display:flex;flex-direction:column">' + dibujo(c.id) +
        '<div style="padding:6px 10px 8px;display:grid;gap:2px;flex:1;align-content:start">' + enlace(c.url, c.nombre) +
        '<div class="sub">' + esc(c.corto) + "</div>" +
        (c.progreso != null ? '<div role="progressbar" aria-valuenow="' + c.progreso + '" aria-valuemin="0" aria-valuemax="100" aria-label="Progreso" style="height:6px;border-radius:3px;background:var(--borde)"><div style="height:100%;width:' + c.progreso + '%;border-radius:3px;background:var(--primario)"></div></div><div class="sub">' + c.progreso + "% completado</div>" : "") +
        (c.ultimoAcceso ? '<div class="sub">Último acceso ' + esc(hace(c.ultimoAcceso)) + "</div>" : "") +
        "</div></div>").join("") + "</div>"
    : '<div class="panel vacio">No hay cursos que coincidan.</div>';
}
`;

/** Calendario del mes, como la vista mensual de Moodle; en pantallas angostas, agenda por días. */
const CALENDARIO = `
const COLOR = { entregas: "var(--entregas)", examenes: "var(--examenes)", clases: "var(--clases)", otros: "var(--otros)" };
const NOMBRE = { entregas: "Entregas", examenes: "Cuestionarios", clases: "Clases", otros: "Otros" };
let mes = null, elegido = null, tipo = "todo";
function accion(a, v) {
  if (a === "mes") { mes = new Date(mes.getFullYear(), mes.getMonth() + Number(v), 1); elegido = null; }
  if (a === "evento") elegido = Number(v);
  if (a === "tipo") { tipo = v; elegido = null; }
  pintar();
}
const punto = (t) => '<span aria-hidden="true" style="display:inline-block;width:9px;height:9px;border-radius:50%;border:2px solid ' + COLOR[t] + ';flex:none"></span>';
function detalle(e) {
  if (!e) return "";
  return '<div class="panel" style="margin-top:12px"><div class="fila" style="align-items:flex-start">' + punto(e.tipo) + '<div style="flex:1"><strong>' + esc(e.nombre) + "</strong>" +
    '<div class="sub">' + esc(e.etiqueta) + (e.curso ? " · " + esc(e.curso) : "") + "</div><div>" + esc(fechaLarga(e.inicio)) +
    (e.duracion ? " · " + esc(duracion(e.duracion)) : "") + (e.lugar ? " · 📍 " + esc(e.lugar) : "") + "</div></div>" + boton(e.url, "Abrir en Moodle") + "</div></div>";
}
function pintar() {
  const eventos = datos.eventos.map((e, i) => ({ ...e, i })).filter((e) => tipo === "todo" || e.tipo === tipo);
  if (!mes) { const d = new Date(); mes = new Date(d.getFullYear(), d.getMonth(), 1); }
  const angosto = window.innerWidth < 560;
  const tipos = [...new Set(datos.eventos.map((e) => e.tipo))];
  const chip = (v, txt) => '<button data-accion="tipo" data-valor="' + v + '" aria-pressed="' + (tipo === v) + '">' + (v !== "todo" ? punto(v) + " " : "") + txt + "</button>";
  let html = '<div class="cabecera"><div><h1>Calendario</h1><div class="sub">' + (datos.curso ? esc(datos.curso) + " · " : "Todos los cursos · ") + "este mes y los próximos " + esc(datos.dias) + " días</div></div>" +
    '<div class="chips">' + chip("todo", "Todo") + tipos.map((t) => chip(t, NOMBRE[t] ?? t)).join("") + "</div></div>";
  if (angosto) {
    let dia = "";
    html += eventos.length ? "" : '<div class="panel vacio">No hay eventos en ese período.</div>';
    for (const e of eventos) {
      const d = fechaDia(e.inicio);
      if (d !== dia) { html += "<h2>" + esc(d) + "</h2>"; dia = d; }
      html += '<div class="fila" style="padding:6px 0;border-bottom:1px solid var(--borde)">' + punto(e.tipo) + '<span class="num" style="width:44px">' + esc(hora(e.inicio)) +
        '</span><div style="flex:1"><button class="enlace" data-accion="evento" data-valor="' + e.i + '">' + esc(e.nombre) + '</button><div class="sub">' + esc(e.curso) + "</div></div></div>";
      if (elegido === e.i) html += detalle(e);
    }
    raiz.innerHTML = html;
    return;
  }
  const anterior = new Date(mes.getFullYear(), mes.getMonth() - 1, 1), siguiente = new Date(mes.getFullYear(), mes.getMonth() + 1, 1);
  const nombreMes = (d, conAnio) => d.toLocaleDateString("es", conAnio ? { month: "long", year: "numeric" } : { month: "long" });
  html += '<div class="cabecera"><button class="enlace" data-accion="mes" data-valor="-1">◂ ' + esc(nombreMes(anterior)) + '</button><h2 style="margin:0">' +
    esc(nombreMes(mes, true)) + '</h2><button class="enlace" data-accion="mes" data-valor="1">' + esc(nombreMes(siguiente)) + " ▸</button></div>";
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const inicio = new Date(mes); inicio.setDate(1 - ((mes.getDay() + 6) % 7));
  html += '<table style="table-layout:fixed"><tr>' + ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => "<th>" + d + "</th>").join("") + "</tr>";
  for (let s = 0; s < 6; s++) {
    const lunes = new Date(inicio); lunes.setDate(inicio.getDate() + s * 7);
    if (s > 3 && lunes.getMonth() !== mes.getMonth()) break;
    html += "<tr>";
    for (let d = 0; d < 7; d++) {
      const dia = new Date(lunes); dia.setDate(lunes.getDate() + d);
      const fuera = dia.getMonth() !== mes.getMonth();
      const delDia = eventos.filter((e) => { const x = new Date(e.inicio * 1000); return x.getFullYear() === dia.getFullYear() && x.getMonth() === dia.getMonth() && x.getDate() === dia.getDate(); });
      const esHoy = dia.getTime() === hoy.getTime();
      html += '<td style="height:64px;padding:3px 5px;vertical-align:top;border:1px solid var(--borde);' + (fuera ? "opacity:.45;" : "") + '">' +
        '<div style="margin-bottom:2px">' + (esHoy ? '<span style="display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--primario);color:var(--primario-texto);font-weight:700">' + dia.getDate() + "</span>" : dia.getDate()) + "</div>" +
        delDia.slice(0, 2).map((e) => '<button class="enlace fila" style="gap:4px;font-size:12px;width:100%;color:var(--texto)" title="' + esc(e.nombre) + '" data-accion="evento" data-valor="' + e.i + '">' + punto(e.tipo) +
          '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(e.nombre) + "</span></button>").join("") +
        (delDia.length > 2 ? '<div class="sub">+' + (delDia.length - 2) + " más</div>" : "") + "</td>";
    }
    html += "</tr>";
  }
  html += "</table>";
  html += elegido != null ? detalle(eventos.find((e) => e.i === elegido)) : '<div class="sub" style="margin-top:8px">Toca un evento para ver el detalle. ' + boton(datos.calendario, "Abrir el calendario en Moodle") + "</div>";
  raiz.innerHTML = html;
}
window.addEventListener("resize", () => datos && pintar());
`;

/** Participantes: tabla como la de Moodle, con búsqueda y filtro por rol. */
const PARTICIPANTES = `
let busqueda = "", rol = "todos";
function accion(a, v) { if (a === "rol") { rol = v; pintarTabla(); pintar.chips(); } }
function alEscribir(el) { if (el.id === "buscar") { busqueda = el.value.toLowerCase(); pintarTabla(); } }
function pintar() {
  raiz.innerHTML = '<div class="cabecera"><div><h1>' + esc(datos.curso) + '</h1><div class="sub">Participantes' + (datos.grupo ? " · grupo " + esc(datos.grupo) : "") +
    '</div></div><input type="search" id="buscar" placeholder="Buscar por nombre" aria-label="Buscar por nombre"></div><div class="chips" id="chips"></div><p class="sub" id="cuenta"></p><div id="tabla"></div>';
  pintar.chips();
  pintarTabla();
}
pintar.chips = () => {
  const chip = (v, txt, n) => '<button data-accion="rol" data-valor="' + v + '" aria-pressed="' + (rol === v) + '">' + txt + " (" + n + ")</button>";
  document.getElementById("chips").innerHTML = chip("todos", "Todos", datos.profesores.length + datos.estudiantes.length) +
    chip("profesores", "Profesores", datos.profesores.length) + chip("estudiantes", "Estudiantes", datos.estudiantes.length);
};
function pintarTabla() {
  const lista = [...(rol !== "estudiantes" ? datos.profesores : []), ...(rol !== "profesores" ? datos.estudiantes : [])]
    .filter((p) => !busqueda || p.nombre.toLowerCase().includes(busqueda));
  const correos = lista.some((p) => p.correo);
  document.getElementById("cuenta").textContent = lista.length + " participantes encontrados";
  document.getElementById("tabla").innerHTML = lista.length
    ? '<table><tr><th>Nombre</th><th>Roles</th><th class="ancho">Grupos</th><th>Último acceso al curso</th>' + (correos ? '<th class="ancho">Correo</th>' : "") + "</tr>" +
      lista.map((p) => '<tr><td><div class="fila">' + avatar(p.nombre) + "<strong>" + esc(p.nombre) + "</strong>" + (p.tu ? ' <span class="pastilla exito">tú</span>' : "") + "</div></td><td>" +
        esc(p.roles.join(", ") || "sin rol") + '</td><td class="ancho">' + esc(p.grupos.join(", ") || "—") + "</td><td>" + esc(hace(p.acceso)) + "</td>" +
        (correos ? '<td class="ancho">' + esc(p.correo ?? "") + "</td>" : "") + "</tr>").join("") + "</table>"
    : '<div class="panel vacio">No hay participantes que coincidan.</div>';
}
`;

/** Calificaciones de un curso: el informe de usuario de Moodle, por categorías y con la retroalimentación plegada. */
const CALIFICACIONES = `
const MODULO = { assign: "Tarea", quiz: "Cuestionario", forum: "Foro", attendance: "Asistencia", workshop: "Taller", lesson: "Lección" };
const cerradas = new Set();
function accion(a, v) { if (a === "plegar") { cerradas.has(v) ? cerradas.delete(v) : cerradas.add(v); pintar(); } }
function color(p) {
  const n = parseFloat(String(p ?? "").replace(",", "."));
  if (Number.isNaN(n)) return "";
  return n >= 70 ? "exito" : n >= 50 ? "aviso" : "peligro";
}
function filas(nodos, nivel, ruta) {
  let h = "";
  nodos.forEach((n, k) => {
    const id = ruta + "." + k;
    const sangria = "padding-left:" + (8 + nivel * 16) + "px";
    if (n.tipo === "categoria") {
      const abierta = !cerradas.has(id);
      h += '<tr style="background:var(--panel)"><td colspan="5" style="' + sangria + '"><button class="enlace" style="color:var(--texto);font-weight:700" data-accion="plegar" data-valor="' + id +
        '" aria-expanded="' + abierta + '">' + (abierta ? "▾ " : "▸ ") + esc(n.nombre) + "</button></td></tr>";
      if (abierta) h += filas(n.hijos, nivel + 1, id);
      if (n.total) h += '<tr><td style="' + sangria + '"><div class="etiqueta">Total</div><strong>' + esc(n.nombre) + '</strong></td><td class="num ancho">' + esc(n.total.ponderacion ?? "") +
        '</td><td class="num"><strong>' + esc(n.total.nota ?? "—") + '</strong></td><td class="num ancho">' + esc(n.total.rango ?? "") + '</td><td class="num">' +
        (n.total.porcentaje ? '<span class="pastilla ' + color(n.total.porcentaje) + '">' + esc(n.total.porcentaje) + "</span>" : "—") + "</td></tr>";
    } else {
      h += '<tr class="arriba etiquetada"><td style="' + sangria + '"><div class="etiqueta">' + esc(MODULO[n.modulo] ?? n.modulo ?? "Ítem") + "</div>" + enlace(n.url, n.nombre) +
        (n.retro ? '<details style="margin-top:4px"><summary>💬 Retroalimentación</summary><div class="panel" style="margin-top:6px">' + rico(n.retro) + "</div></details>" : "") +
        '</td><td class="num ancho">' + esc(n.ponderacion ?? "") + '</td><td class="num">' + esc(n.nota ?? "—") + '</td><td class="num ancho">' + esc(n.rango ?? "") +
        '</td><td class="num">' + (n.porcentaje ? '<span class="pastilla ' + color(n.porcentaje) + '">' + esc(n.porcentaje) + "</span>" : "—") + "</td></tr>";
    }
  });
  return h;
}
function pintar() {
  let html = '<div class="cabecera"><div><h1>' + esc(datos.curso) + '</h1><div class="sub">Informe de calificaciones</div></div>' +
    (datos.total ? '<div class="panel" style="text-align:right"><div class="etiqueta">Total del curso</div><strong style="font-size:17px">' + esc(datos.total.nota ?? "—") +
      '</strong><div class="sub">' + esc([datos.total.rango && "rango " + datos.total.rango, datos.total.porcentaje].filter(Boolean).join(" · ")) + "</div></div>" : "") + "</div>";
  if (!datos.arbol.length) { raiz.innerHTML = html + '<div class="panel vacio">No hay calificaciones visibles en este curso.</div>'; return; }
  html += '<table><tr><th>Ítem de calificación</th><th class="num ancho">Ponderación</th><th class="num">Calificación</th><th class="num ancho">Rango</th><th class="num">Porcentaje</th></tr>' +
    filas(datos.arbol, 0, "r") + "</table>" + '<p style="text-align:right">' + boton(datos.url, "Ver en Moodle") + "</p>";
  raiz.innerHTML = html;
}
`;

/** Una tarea: fechas, enunciado, estado de la entrega y comentario del profesor, como la página de la tarea en Moodle. */
const TAREA = `
const ESTADO_COLOR = { submitted: "exito", draft: "aviso", reopened: "aviso", new: "" };
function archivos(lista, plegado) {
  if (!lista?.length) return "";
  const orden = [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
  const fechas = new Set(orden.map((f) => f.fecha).filter(Boolean));
  const una = fechas.size === 1 && orden.length > 1;
  const items = orden.map((f) => '<div class="fila">📄 ' + enlace(f.url, f.nombre) + (f.fecha && !una ? ' <span class="sub">' + esc(fechaLarga(f.fecha)) + "</span>" : "") + "</div>").join("");
  const pie = una ? '<div class="sub">Subidos el ' + esc(fechaLarga([...fechas][0])) + "</div>" : "";
  if (!plegado && orden.length <= 3) return items + pie;
  return '<details><summary>📎 Ver ' + (orden.length === 1 ? "el archivo" : "los " + orden.length + " archivos") + "</summary>" +
    '<div style="margin-top:4px;max-height:320px;overflow:auto">' + items + "</div>" + pie + "</details>";
}
function fila(nombre, valor, clase) {
  return valor ? '<tr><th style="width:34%;border-bottom:1px solid var(--borde)">' + nombre + '</th><td style="' + (clase ? "background:var(--" + clase + ")" : "") + '">' + valor + "</td></tr>" : "";
}
function tiempo(d) {
  const e = d.entrega, limite = d.vence;
  if (!limite) return null;
  if (e?.clave === "submitted" && e.modificada) {
    const dif = limite - e.modificada;
    return ["exito", dif >= 0 ? "La tarea fue enviada " + duracion(dif) + " antes de la fecha límite" : "La tarea fue enviada " + duracion(-dif) + " tarde"];
  }
  const resta = limite - ahora();
  return resta >= 0 ? [resta < 2 * DIA ? "peligro" : resta < 5 * DIA ? "aviso" : "", "Faltan " + duracion(resta)] : ["peligro", "La tarea está retrasada por " + duracion(-resta)];
}
function pintar() {
  const d = datos, e = d.entrega, r = d.retro;
  const largo = (d.enunciado ?? "").length > 900;
  let html = '<div class="cabecera"><div class="fila"><span style="font-size:20px" aria-hidden="true">📝</span><div><h1>' + esc(d.nombre) + '</h1><div class="sub">' + esc(d.curso) +
    "</div></div></div>" + '<div class="chips">' + boton(d.entregar, "📤 Entregar en Moodle", true) + boton(d.url, "Abrir en Moodle") + "</div></div>";
  html += '<div class="panel"><div>' + (d.apertura ? "<strong>Apertura:</strong> " + esc(fechaLarga(d.apertura)) + "<br>" : "") +
    (d.vence ? "<strong>Cierre:</strong> " + esc(fechaLarga(d.vence)) + "<br>" : "") + (d.corte ? "<strong>Fecha límite:</strong> " + esc(fechaLarga(d.corte)) : "") + "</div>" +
    (d.enunciado ? '<hr style="border:0;border-top:1px solid var(--borde)">' + (largo ? '<details><summary>Ver enunciado completo</summary><div style="margin-top:6px">' + rico(d.enunciado) + "</div></details>" : rico(d.enunciado)) : "") +
    (d.adjuntos.length ? '<div style="margin-top:8px">' + archivos(d.adjuntos) + "</div>" : "") + "</div>";
  if (e) {
    const t = tiempo(d);
    html += "<h2>Estado de la entrega</h2><table>" +
      fila("Estado de la entrega", esc(e.estado), ESTADO_COLOR[e.clave]) +
      fila("Estado de la calificación", e.calificada == null ? "" : e.calificada ? "Calificado" : "Sin calificar", e.calificada ? "exito" : "") +
      fila("Tiempo restante", t ? esc(t[1]) : "", t?.[0]) +
      fila("¿Se puede entregar?", esc(e.disponibilidad)) +
      fila("Última modificación", e.modificada ? esc(fechaLarga(e.modificada)) : "") +
      fila("Archivos enviados", archivos(e.archivos)) +
      fila("Texto en línea", e.texto ? '<details><summary>Ver texto</summary><div>' + rico(e.texto) + "</div></details>" : "") +
      fila("Avisos", e.avisos.map(esc).join("<br>")) + "</table>";
  }
  if (r) {
    html += "<h2>Comentario</h2><table>" + fila("Calificación", "<strong>" + esc(r.nota ?? "—") + (d.notaMaxima ? " / " + esc(d.notaMaxima) : "") + "</strong>") +
      fila("Calificado el", r.fecha ? esc(fechaLarga(r.fecha)) : "") +
      fila("Comentarios de retroalimentación", r.comentarios.map((c) => rico(c)).join("<hr>")) +
      fila("Archivos del profesor", archivos(r.archivos, true)) + "</table>";
  }
  raiz.innerHTML = html;
}
`;

/**
 * Asistencia: una fila por materia, una columna por cada asistencia (primer parcial, segundo parcial…)
 * y el total (promedio) para ver si se cumple el mínimo. Sirve también con una sola asistencia por
 * materia o sin mínimo exigido (umbral 0).
 */
const ASISTENCIA = `
const ESTADO = { ok: "exito", justo: "aviso", riesgo: "peligro", perdida: "peligro", vacia: "", error: "peligro" };
const TOTAL = { pasa: ["exito", "Cumple"], riesgo: ["aviso", "Por debajo"], perdida: ["peligro", "No alcanza"], sinminimo: ["", ""] };
const pct = (n) => (n == null ? "—" : n.toLocaleString("es", { maximumFractionDigits: 1 }) + " %");
const color = (e) => (["ok", "pasa", "sinminimo"].includes(e) ? "var(--exito-fuerte)" : e === "justo" ? "var(--aviso-fuerte)" : "var(--peligro-fuerte)");
function barra(valor, maximo, estado) {
  if (valor == null) return "";
  const c = color(estado), max = Math.min(100, maximo ?? valor), actual = Math.min(100, valor);
  return '<div aria-hidden="true" style="position:relative;height:6px;border-radius:3px;background:var(--borde);margin-top:3px">' +
    '<div style="position:absolute;inset:0 auto 0 0;width:' + max + '%;border-radius:3px;background:' + c + ';opacity:.25"></div>' +
    '<div style="position:absolute;inset:0 auto 0 0;width:' + actual + '%;border-radius:3px;background:' + c + '"></div>' +
    (datos.umbral ? '<div style="position:absolute;top:-2px;bottom:-2px;left:' + datos.umbral + '%;width:2px;background:var(--texto)"></div>' : "") + "</div>";
}
function faltas(a) {
  if (!datos.umbral) return "";
  if (a.estado === "perdida") return "ya no llegas";
  if (a.faltasPermitidas == null) return "";
  if (a.restantes === 0) return "terminó";
  if (a.faltasPermitidas <= 0) return "no puedes faltar";
  return "puedes faltar " + a.faltasPermitidas + " de " + a.restantes;
}
const chip = (txt, clase) => '<div style="margin-top:4px;min-height:17px">' + (txt ? '<span class="pastilla ' + (clase ?? "") + '">' + esc(txt) + "</span>" : "") + "</div>";
function celda(a) {
  if (!a) return '<td class="sub">—</td>';
  if (a.porcentaje == null) return '<td><div class="sub">' + enlace(a.url, a.mensaje ?? "Sin sesiones") + "</div></td>";
  const f = faltas(a);
  return '<td title="' + esc(a.nombre + ": " + a.registradas + " de " + a.total + " sesiones registradas · máximo posible " + pct(a.maximo)) + '">' +
    '<button class="enlace" style="color:var(--texto);font-weight:700;white-space:nowrap" data-url="' + esc(a.url) + '">' + pct(a.porcentaje) + "</button>" +
    barra(a.porcentaje, a.maximo, a.estado) + chip(f, ESTADO[a.estado]) + "</td>";
}
function celdaTotal(t) {
  if (!t) return '<td class="sub">—</td>';
  const [clase, txt] = TOTAL[t.estado] ?? ["", ""];
  return '<td style="background:var(--panel)"><strong style="font-size:15px;white-space:nowrap">' + pct(t.porcentaje) + "</strong>" +
    barra(t.porcentaje, t.maximo, t.estado) + chip(txt, clase) + "</td>";
}
function encabezados(n) {
  const cols = [];
  for (let i = 0; i < n; i++) {
    const nombres = [...new Set(datos.materias.filter((m) => m.actividades.length === n).map((m) => m.actividades[i]?.nombre).filter(Boolean))];
    const corto = nombres.length === 1 ? nombres[0].replace(/^asistencia\\s+(del?\\s+)?/i, "") : "";
    cols.push(corto ? corto[0].toUpperCase() + corto.slice(1) : n === 1 ? "Asistencia" : "Asistencia " + (i + 1));
  }
  return cols;
}
function pintar() {
  const u = datos.umbral;
  let html = '<div class="cabecera"><div><h1>Asistencia</h1><div class="sub">' +
    (u ? "Mínimo exigido: " + u + " % · la línea negra marca el mínimo; lo claro, tu máximo posible" : "Tu institución no exige un mínimo de asistencia") + "</div></div></div>";
  if (datos.abiertas.length)
    html += datos.abiertas.map((s) => '<div class="panel fila" style="background:var(--info);margin-bottom:6px;justify-content:space-between"><div>📍 <strong>Sesión abierta:</strong> ' +
      esc(s.actividad) + ' <span class="sub">' + esc(s.curso) + " · " + esc(s.cuando) + "</span></div>" + boton(s.url, "Marcar en Moodle", true) + "</div>").join("");
  if (!datos.materias.length) {
    raiz.innerHTML = html + '<div class="panel vacio">No hay actividades de asistencia en tus cursos. Puede que tu institución no la registre en Moodle.</div>';
    return;
  }
  const n = Math.max(...datos.materias.map((m) => m.actividades.length));
  const conTotal = n > 1;
  if (window.innerWidth < 560) {
    for (const m of datos.materias) {
      html += '<div class="panel" style="margin-bottom:6px"><strong>' + esc(m.curso) + '</strong><table style="margin-top:4px">' +
        m.actividades.map((a) => '<tr><td style="width:45%">' + esc(a.nombre) + "</td>" + celda(a) + "</tr>").join("") +
        (conTotal && m.actividades.length > 1 ? '<tr><td><strong>Total (promedio)</strong></td>' + celdaTotal(m.total) + "</tr>" : "") + "</table></div>";
    }
  } else {
    html += '<table style="table-layout:fixed"><tr><th style="width:' + (conTotal ? 28 : 40) + '%">Materia</th>' +
      encabezados(n).map((c) => "<th>" + esc(c) + "</th>").join("") + (conTotal ? "<th>Total (promedio)</th>" : "") + "</tr>";
    for (const m of datos.materias)
      html += "<tr><td><strong>" + esc(m.curso) + "</strong></td>" + Array.from({ length: n }, (_, i) => celda(m.actividades[i])).join("") +
        (conTotal ? celdaTotal(m.total) : "") + "</tr>";
    html += "</table>";
  }
  raiz.innerHTML = html + '<p class="sub">' + (conTotal ? "El total es el promedio de las asistencias de cada materia. " : "") +
    "El máximo posible supone que asistes a todas las sesiones que quedan; cada falta cuenta como 0 puntos.</p>";
}
window.addEventListener("resize", () => datos && pintar());
`;

/** Panel de inicio: el resumen de la semana en una sola vista. */
const INICIO = `
const ICONO = { Tarea: "📝", Cuestionario: "❓", Foro: "💬", Asistencia: "🏫" };
function contador(n, texto, clase) {
  return '<div class="panel"><div style="font-size:20px;font-weight:700' + (clase && n ? ";color:var(--" + clase + "-fuerte)" : "") + '">' + n + '</div><div class="sub">' + texto + "</div></div>";
}
function evento(e) {
  const d = e.vence - ahora();
  const clase = d < 0 || d < 2 * DIA ? "peligro" : d < 5 * DIA ? "aviso" : "";
  return "<tr><td>" + '<div class="fila"><span aria-hidden="true">' + (ICONO[e.tipo] ?? "📌") + "</span><div>" + enlace(e.url, e.nombre) +
    '<div class="sub">' + esc(e.curso) + " · " + esc(fechaDia(e.vence)) + " " + esc(hora(e.vence)) + "</div></div></div></td>" +
    '<td class="num"><span class="pastilla ' + clase + '">' + esc(cuando(e.vence)) + "</span>" +
    '<div style="margin-top:4px">' + (e.entregar ? boton(e.entregar, "📤 Entregar", true) : e.accion ? boton(e.url, esc(e.accion)) : "") + "</div></td></tr>";
}
function pintar() {
  const n = datos.notificaciones;
  let html = '<div class="cabecera"><div><h1>Tu semana en Moodle</h1><div class="sub">' + esc(fechaDia(datos.fecha)) + "</div></div></div>" +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px">' +
    contador(datos.porEntregar.length, "por entregar (" + esc(datos.dias) + " días)", "aviso") +
    contador(datos.vencidas.length, "vencidas sin entregar", "peligro") +
    contador(datos.anuncios.length, "anuncios nuevos", "") +
    contador(n ? n.sinLeer : "—", "notificaciones sin leer", "") + "</div>";
  for (const [k, txt] of Object.entries(datos.errores ?? {})) html += '<p class="pastilla peligro">No se pudo leer ' + esc(k) + ": " + esc(txt) + "</p>";
  if (datos.vencidas.length) html += "<h2>⚠ Vencidas</h2><table>" + datos.vencidas.map(evento).join("") + "</table>";
  html += "<h2>Por entregar</h2>" + (datos.porEntregar.length ? "<table>" + datos.porEntregar.map(evento).join("") + "</table>" : '<div class="panel vacio">Nada pendiente esta semana. 🎉</div>');
  if (datos.anuncios.length) {
    html += "<h2>📢 Anuncios</h2><table>" + datos.anuncios.map((a) => "<tr><td>" + enlace(a.url, a.titulo) + '<div class="sub">' + esc(a.curso) + " · " + esc(hace(a.fecha)) + "</div></td></tr>").join("") + "</table>";
  }
  if (n?.lista?.length) {
    html += "<h2>🔔 Sin leer</h2><table>" + n.lista.map((x) => "<tr><td>" + enlace(x.url, x.asunto) + '</td><td class="num sub">' + esc(hace(x.fecha)) + "</td></tr>").join("") + "</table>";
  }
  raiz.innerHTML = html;
}
`;

/** Trabajos atrasados: qué se puede recuperar todavía y qué ya no. */
const ATRASADOS = `
function fila(t, derecha, extra) {
  return "<tr><td>" + enlace(t.url, t.nombre) + '<div class="sub">' + esc(t.curso) + (t.vencio ? " · venció hace " + esc(duracion(ahora() - t.vencio)) : "") + (extra ? " · " + extra : "") +
    '</div></td><td class="num">' + derecha + "</td></tr>";
}
function bloque(titulo, sub, filas) {
  return filas.length ? "<h2>" + titulo + ' <span class="sub">' + sub + "</span></h2><table>" + filas.join("") + "</table>" : "";
}
function pintar() {
  const d = datos;
  const total = d.recuperables.length + d.borradores.length + d.perdidas.length + d.cuestionarios.length;
  let html = '<div class="cabecera"><div><h1>Trabajos atrasados</h1><div class="sub">Últimos ' + esc(d.dias) + " días" +
    (d.revisadas ? " · revisé " + d.revisadas.tareas + " tareas y " + d.revisadas.cuestionarios + " cuestionarios" : "") + "</div></div></div>";
  if (!total) { raiz.innerHTML = html + '<div class="panel vacio">No tienes trabajos atrasados. 🎉</div>'; return; }
  html += bloque("✅ Aún puedes entregar", "Moodle todavía acepta la entrega (llegará con retraso).",
    d.recuperables.map((t) => fila(t, boton(t.entregar, "📤 Entregar", true), t.corte ? '<span class="pastilla aviso">cierre definitivo ' + esc(cuando(t.corte).replace("faltan", "en")) + "</span>" : "")));
  html += bloque("📝 Borradores sin enviar", "Los subiste pero no los enviaste para calificar.",
    d.borradores.map((t) => fila(t, t.bloqueada ? '<span class="pastilla peligro">cerrada</span>' : boton(t.entregar, "Enviar en Moodle", true))));
  html += bloque("⛔ Ya no se pueden entregar", "Habla con tu profesor si necesitas una prórroga.",
    d.perdidas.map((t) => fila(t, '<span class="pastilla peligro">cerrada</span>', esc(t.motivo))));
  html += bloque("❓ Cuestionarios sin intento", "Ya cerraron.",
    d.cuestionarios.map((q) => "<tr><td>" + esc(q.nombre) + '<div class="sub">' + esc(q.curso) + '</div></td><td class="num sub">cerró hace ' + esc(duracion(ahora() - q.cerro)) + "</td></tr>"));
  raiz.innerHTML = html;
}
`;

/** Página del curso: secciones plegables con sus actividades, como la portada del curso en Moodle. */
const CURSO = `
const ICONO = { assign: "📝", quiz: "❓", forum: "💬", resource: "📄", folder: "📁", url: "🔗", page: "📃", label: "🏷", attendance: "🏫",
  book: "📚", lesson: "📖", choice: "☑", feedback: "📋", workshop: "🛠", glossary: "🔤", wiki: "🌐", h5pactivity: "🎮", scorm: "📦", lti: "🧩", data: "🗂", chat: "💭", bigbluebuttonbn: "🎥", zoom: "🎥" };
const abiertas = new Set([0]);
let busqueda = "";
function accion(a, v) { if (a === "plegar") { const i = +v; abiertas.has(i) ? abiertas.delete(i) : abiertas.add(i); pintarLista(); } }
function alEscribir(el) { if (el.id === "buscar") { busqueda = el.value.toLowerCase(); pintarLista(); } }
function pintar() {
  const acts = datos.secciones.flatMap((s) => s.actividades);
  const conEstado = acts.filter((a) => a.completada != null);
  const hechas = conEstado.filter((a) => a.completada).length;
  raiz.innerHTML = '<div class="cabecera"><div><h1>' + enlace(datos.url, datos.curso) + '</h1><div class="sub">' + datos.secciones.length + " secciones · " + acts.length + " actividades" +
    (conEstado.length ? " · " + hechas + " de " + conEstado.length + " completadas" : "") + '</div></div><input type="search" id="buscar" placeholder="Buscar en el curso" aria-label="Buscar en el curso"></div><div id="lista"></div>';
  pintarLista();
}
function actividad(a) {
  const marca = a.completada == null ? "" : a.completada ? '<span class="pastilla exito" title="Completada">✓ Hecho</span>' : '<span class="pastilla">Pendiente</span>';
  const archivos = a.archivos?.length > 1 ? '<details><summary>' + a.archivos.length + " archivos</summary>" + a.archivos.map((f) => "<div>" + enlace(f.url, "📎 " + f.nombre) + "</div>").join("") + "</details>"
    : a.archivos?.length === 1 && a.tipo !== "resource" ? "<div>" + enlace(a.archivos[0].url, "📎 " + a.archivos[0].nombre) + "</div>" : "";
  return '<tr class="arriba"><td style="width:28px;text-align:center;padding-top:6px" aria-hidden="true">' + (ICONO[a.tipo] ?? "📌") + "</td><td>" + enlace(a.url, a.nombre) +
    plegable(a.descripcion) + archivos +
    '</td><td class="num">' + marca + "</td></tr>";
}
function pintarLista() {
  const q = busqueda;
  let html = "";
  datos.secciones.forEach((s, i) => {
    const acts = q ? s.actividades.filter((a) => (a.nombre + " " + (a.descripcion ?? "") + " " + (a.archivos ?? []).map((f) => f.nombre).join(" ")).toLowerCase().includes(q)) : s.actividades;
    if (q && !acts.length) return;
    const abierta = q || abiertas.has(i);
    const hechas = s.actividades.filter((a) => a.completada).length, con = s.actividades.filter((a) => a.completada != null).length;
    html += '<div style="border:1px solid var(--borde);border-radius:var(--radio);margin-bottom:6px">' +
      '<button data-accion="plegar" data-valor="' + i + '" aria-expanded="' + !!abierta + '" style="width:100%;border:0;border-radius:var(--radio);display:flex;justify-content:space-between;gap:8px;background:var(--panel);padding:6px 10px;font-weight:600">' +
      "<span>" + (abierta ? "▾ " : "▸ ") + esc(s.nombre || "Sección " + i) + '</span><span class="sub">' + (con ? hechas + "/" + con + " · " : "") + s.actividades.length + " act.</span></button>" +
      (abierta ? (s.resumen ? '<div style="padding:6px 10px 0">' + plegable(s.resumen, 220) + "</div>" : "") + (acts.length ? "<table>" + acts.map(actividad).join("") + "</table>" : '<div class="vacio">Sin actividades.</div>') : "") +
      "</div>";
  });
  document.getElementById("lista").innerHTML = html || '<div class="panel vacio">No hay coincidencias.</div>';
}
`;

/** Mensajes: lista de conversaciones con no leídos. */
const MENSAJES = `
function pintar() {
  const cs = datos.conversaciones;
  const sinLeer = cs.reduce((s, c) => s + c.sinLeer, 0);
  let html = '<div class="cabecera"><div><h1>Mensajes</h1><div class="sub">' + cs.length + " conversaciones" + (sinLeer ? " · " + sinLeer + " sin leer" : "") +
    "</div></div>" + boton(datos.url, "Abrir en Moodle") + "</div>";
  if (!cs.length) { raiz.innerHTML = html + '<div class="panel vacio">No tienes conversaciones.</div>'; return; }
  html += "<table>" + cs.map((c) => '<tr><td style="width:32px">' + avatar(c.nombre) + "</td><td>" +
    '<div style="' + (c.sinLeer ? "font-weight:700" : "") + '">' + enlace(c.url, c.nombre) + "</div>" +
    (c.ultimo ? '<div class="sub" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:60vw">' + (c.ultimo.tuyo ? "Tú: " : "") + esc(c.ultimo.texto) + "</div>" : "") +
    '</td><td class="num"><div class="sub">' + (c.ultimo ? esc(hace(c.ultimo.fecha)) : "") + "</div>" +
    (c.sinLeer ? '<span class="pastilla peligro">' + c.sinLeer + "</span>" : "") + "</td></tr>").join("") + "</table>";
  raiz.innerHTML = html;
}
`;

/** Conversación: burbujas de chat. */
const CONVERSACION = `
function pintar() {
  let html = '<div class="cabecera"><div><h1>' + esc(datos.titulo) + '</h1><div class="sub">' + datos.mensajes.length + " mensajes</div></div>" + boton(datos.url, "Responder en Moodle") + "</div>";
  if (!datos.mensajes.length) { raiz.innerHTML = html + '<div class="panel vacio">Sin mensajes.</div>'; return; }
  let dia = "";
  for (const m of datos.mensajes) {
    const d = fechaDia(m.fecha);
    if (d !== dia) { html += '<div class="sub" style="text-align:center;margin:8px 0 4px">' + esc(d) + "</div>"; dia = d; }
    html += '<div style="display:flex;gap:6px;margin:4px 0;' + (m.tuyo ? "flex-direction:row-reverse" : "") + '">' + (m.tuyo ? "" : avatar(m.autor)) +
      '<div style="max-width:80%;padding:6px 10px;border-radius:12px;' + (m.tuyo ? "background:var(--primario);color:var(--primario-texto);border-bottom-right-radius:4px" : "background:var(--panel);border-bottom-left-radius:4px") + '">' +
      (m.tuyo ? "" : '<div style="font-size:11.5px;font-weight:600">' + esc(m.autor) + "</div>") +
      rico(m.texto) + '</div><div style="font-size:10.5px;opacity:.75;text-align:right">' + esc(hora(m.fecha)) + "</div></div></div>";
  }
  raiz.innerHTML = html;
}
`;

/** Anuncios: discusiones recientes de los foros de avisos. */
const ANUNCIOS = `
let curso = "";
function accion(a, v) { if (a === "curso") { curso = v; pintar(); } }
function pintar() {
  const ds = datos.discusiones;
  const cursos = [...new Set(ds.map((d) => d.curso))];
  const lista = curso ? ds.filter((d) => d.curso === curso) : ds;
  const chip = (v, txt) => '<button data-accion="curso" data-valor="' + esc(v) + '" aria-pressed="' + (curso === v) + '">' + esc(txt) + "</button>";
  let html = '<div class="cabecera"><div><h1>📢 Anuncios</h1><div class="sub">' + ds.length + " en los últimos " + esc(datos.dias) + " días</div></div></div>";
  if (cursos.length > 1) html += '<div class="chips" style="margin-bottom:6px">' + chip("", "Todos") + cursos.map((c) => chip(c, c)).join("") + "</div>";
  if (!lista.length) { raiz.innerHTML = html + '<div class="panel vacio">No hay anuncios recientes.</div>'; return; }
  html += lista.map((d) => '<div style="border-bottom:1px solid var(--borde);padding:6px 0"><div class="fila" style="justify-content:space-between;align-items:flex-start"><div>' +
    '<div style="font-weight:600">' + enlace(d.url, d.titulo) + '</div><div class="sub">' + esc(d.curso) + (d.autor ? " · " + esc(d.autor) : "") + " · " + esc(hace(d.fecha)) + "</div></div>" +
    (d.respuestas ? '<span class="pastilla">💬 ' + d.respuestas + "</span>" : "") + "</div>" +
    (d.texto || d.extracto ? '<div style="margin-top:3px">' + plegable(d.texto ?? d.extracto, 220) + "</div>" : "") + "</div>").join("");
  raiz.innerHTML = html;
}
`;

/** Discusión de foro: mensajes anidados como en Moodle. */
const DISCUSION = `
function pintar() {
  let html = '<div class="cabecera"><div><h1>' + esc(datos.titulo) + '</h1><div class="sub">' + datos.posts.length + " mensajes</div></div>" + boton(datos.url, "Responder en Moodle") + "</div>";
  html += datos.posts.map((p, i) => '<div style="margin:6px 0 6px ' + p.nivel * 16 + "px;border:1px solid var(--borde);border-radius:var(--radio);padding:8px 10px;" + (i === 0 ? "border-left:3px solid var(--primario)" : "") + '">' +
    '<div class="fila">' + avatar(p.autor) + '<div><div style="font-weight:600">' + esc(p.asunto) + '</div><div class="sub">' + esc(p.autor) + " · " + esc(fechaLarga(p.fecha)) + "</div></div></div>" +
    '<div style="margin-top:6px">' + rico(p.texto) + "</div>" +
    (p.adjuntos?.length ? '<div style="margin-top:4px">' + p.adjuntos.map((a) => enlace(a.url, "📎 " + a.nombre)).join(" · ") + "</div>" : "") + "</div>").join("");
  raiz.innerHTML = html;
}
`;

/** Notificaciones: la campana de Moodle. */
const NOTIFICACIONES = `
let soloSinLeer = false;
function accion(a) { if (a === "sinleer") { soloSinLeer = !soloSinLeer; pintar(); } }
function pintar() {
  const lista = soloSinLeer ? datos.lista.filter((n) => !n.leida) : datos.lista;
  let html = '<div class="cabecera"><div><h1>🔔 Notificaciones</h1><div class="sub">' + (datos.sinLeer ? datos.sinLeer + " sin leer" : "Todo leído") + '</div></div><div class="chips">' +
    '<button data-accion="sinleer" aria-pressed="' + soloSinLeer + '">Solo sin leer</button>' + boton(datos.url, "Ver todas") + "</div></div>";
  if (!lista.length) { raiz.innerHTML = html + '<div class="panel vacio">No hay notificaciones.</div>'; return; }
  html += "<table>" + lista.map((n) => '<tr><td style="width:14px">' + (n.leida ? "" : '<span aria-label="sin leer" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--enlace)"></span>') +
    '</td><td><div style="' + (n.leida ? "" : "font-weight:600") + '">' + enlace(n.url, n.asunto) + "</div>" +
    (n.extracto ? '<div class="sub" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(n.extracto) + "</div>" : "") +
    '</td><td class="num sub">' + esc(hace(n.fecha)) + "</td></tr>").join("") + "</table>";
  raiz.innerHTML = html;
}
`;

/** Mis grupos: tarjetas por curso con los integrantes. */
const GRUPOS = `
function pintar() {
  const cs = datos.cursos;
  let html = '<div class="cabecera"><div><h1>Mis grupos</h1><div class="sub">' + cs.reduce((s, c) => s + c.grupos.length, 0) + " grupos en " + cs.length + " cursos</div></div></div>";
  if (!cs.length) { raiz.innerHTML = html + '<div class="panel vacio">No perteneces a ningún grupo en tus cursos.</div>'; return; }
  for (const c of cs) {
    html += "<h2>" + esc(c.curso) + '</h2><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px">';
    html += c.grupos.map((g) => '<div class="panel"><div style="font-weight:600;margin-bottom:4px">' + esc(g.nombre) + ' <span class="sub">· ' + g.integrantes.length + "</span></div>" +
      g.integrantes.map((u) => '<div class="fila" style="margin:2px 0">' + avatar(u.nombre) + "<span" + (u.tu ? ' style="font-weight:700"' : "") + ">" + esc(u.nombre) + (u.tu ? " (tú)" : "") + "</span></div>").join("") + "</div>").join("");
    html += "</div>" + (c.otros?.length ? '<div class="sub" style="margin-top:4px">También: ' + c.otros.map(esc).join(", ") + "</div>" : "");
  }
  raiz.innerHTML = html;
}
`;

/** Vista previa de una acción preparar_*: solo muestra; la confirmación es siempre en el chat. */
const PREVIA = `
const CLASE = { bloqueo: "peligro", aviso: "aviso", lista: "" };
function pintar() {
  const d = datos;
  let html = '<div class="cabecera"><div><div class="etiqueta">Vista previa · aún no se ha hecho nada</div><h1>' + esc(d.titulo ?? "Acción preparada") + "</h1></div></div>";
  if (d.filas.length) html += "<table>" + d.filas.map(([k, v]) => '<tr><th style="width:30%;border-bottom:1px solid var(--borde);font-weight:600;vertical-align:top">' + esc(k) + '</th><td>' + rico(v) + "</td></tr>").join("") + "</table>";
  for (const b of d.bloques) {
    const c = CLASE[b.tipo];
    html += '<div class="panel" style="margin-top:8px;' + (c ? "background:var(--" + c + ");color:var(--" + c + "-fuerte)" : "") + '">' +
      (b.titulo ? '<div style="font-weight:700">' + (b.tipo === "bloqueo" ? "⛔ " : b.tipo === "aviso" ? "⚠ " : "") + esc(b.titulo) + "</div>" : "") +
      (b.items.length ? '<ul style="margin:4px 0 0;padding-left:18px">' + b.items.map((i) => "<li>" + esc(i) + "</li>").join("") + "</ul>" : "") + "</div>";
  }
  if (d.notas.length) html += '<div class="panel texto" style="margin-top:8px;background:var(--aviso);color:var(--aviso-fuerte)">⚠ ' + d.notas.map(esc).join("\\n") + "</div>";
  html += '<div class="panel" style="margin-top:8px;' + (d.listo ? "background:var(--info)" : "") + '">' + (d.listo
    ? "✋ Para hacerlo, <b>dile en el chat que confirmas</b>. Nada cambia en Moodle hasta entonces."
    : "No se puede confirmar esta acción.") + "</div>";
  raiz.innerHTML = html;
}
`;

/** Mis archivos privados: por carpeta, con búsqueda y orden. */
const ARCHIVOS = `
const ICONO = { pdf: "📕", doc: "📘", docx: "📘", odt: "📘", xls: "📗", xlsx: "📗", ods: "📗", csv: "📗", ppt: "📙", pptx: "📙", odp: "📙",
  png: "🖼", jpg: "🖼", jpeg: "🖼", gif: "🖼", webp: "🖼", zip: "🗜", rar: "🗜", "7z": "🗜", mp4: "🎬", mp3: "🎵", txt: "📄", md: "📄" };
let busqueda = "", orden = "fecha";
const ext = (n) => (String(n).match(/\\.([^.]+)$/)?.[1] ?? "").toLowerCase();
function peso(b) { return b < 1024 ? b + " B" : b < 1048576 ? Math.ceil(b / 1024) + " KB" : (b / 1048576).toLocaleString("es", { maximumFractionDigits: 1 }) + " MB"; }
function accion(a, v) { if (a === "orden") { orden = v; pintarLista(); pintarChips(); } }
function alEscribir(el) { if (el.id === "buscar") { busqueda = el.value.toLowerCase(); pintarLista(); } }
function pintarChips() {
  document.getElementById("chips").innerHTML = [["fecha", "Recientes"], ["nombre", "Nombre"], ["tamano", "Tamaño"]]
    .map(([v, t]) => '<button data-accion="orden" data-valor="' + v + '" aria-pressed="' + (orden === v) + '">' + t + "</button>").join("");
}
function pintar() {
  const fs = datos.archivos;
  raiz.innerHTML = '<div class="cabecera"><div><h1>Mis archivos privados</h1><div class="sub">' + fs.length + " archivos · " + peso(fs.reduce((s, f) => s + f.tamano, 0)) + "</div></div>" +
    boton(datos.url, "Gestionar en Moodle") + "</div>" +
    (fs.length ? '<div class="fila" style="flex-wrap:wrap;justify-content:space-between;margin-bottom:6px"><input type="search" id="buscar" placeholder="Buscar archivo" aria-label="Buscar archivo"><div class="chips" id="chips"></div></div>' : "") +
    '<div id="lista"></div><p class="sub">Para entregar uno en una tarea, pídeselo al asistente en el chat: te mostrará una vista previa antes de hacer nada.</p>';
  if (!fs.length) { document.getElementById("lista").innerHTML = '<div class="panel vacio">No tienes archivos privados. Puedes subirlos desde la app de Moodle (menú → Archivos) o con "Gestionar en Moodle".</div>'; return; }
  pintarChips();
  pintarLista();
}
function pintarLista() {
  const lista = datos.archivos.filter((f) => !busqueda || (f.carpeta + f.nombre).toLowerCase().includes(busqueda));
  const cmp = { fecha: (a, b) => (b.fecha ?? 0) - (a.fecha ?? 0), nombre: (a, b) => a.nombre.localeCompare(b.nombre, "es"), tamano: (a, b) => b.tamano - a.tamano }[orden];
  const carpetas = [...new Set(lista.map((f) => f.carpeta))].sort((a, b) => a.localeCompare(b, "es"));
  let html = "";
  for (const c of carpetas) {
    if (carpetas.length > 1 || c !== "/") html += "<h2>📁 " + esc(c === "/" ? "Raíz" : c.replace(/^\\/|\\/$/g, "")) + "</h2>";
    html += "<table>" + lista.filter((f) => f.carpeta === c).sort(cmp).map((f) => '<tr><td style="width:26px;text-align:center" aria-hidden="true">' + (ICONO[ext(f.nombre)] ?? "📄") + "</td><td>" +
      enlace(f.url, f.nombre) + '</td><td class="num sub" style="width:76px">' + peso(f.tamano) + '</td><td class="num sub ancho" style="width:100px">' + (f.fecha ? esc(hace(f.fecha)) : "") + "</td></tr>").join("") + "</table>";
  }
  document.getElementById("lista").innerHTML = html || '<div class="panel vacio">No hay coincidencias.</div>';
}
`;

/** Resultado de confirmar: qué se hizo y el enlace para comprobarlo en Moodle. */
const RESULTADO = `
function pintar() {
  const d = datos;
  raiz.innerHTML = '<div class="panel" style="background:var(--exito);color:var(--exito-fuerte)"><div class="fila" style="justify-content:space-between;flex-wrap:wrap">' +
    '<div><h1>✔ ' + esc(d.titulo) + "</h1>" + (d.nombre ? '<div style="opacity:.85">' + esc(d.nombre) + "</div>" : "") + "</div>" +
    boton(d.enlace, esc(d.boton ?? "Ver en Moodle"), true) + "</div></div>" +
    (d.detalle?.length > 1 ? '<div class="sub texto" style="margin-top:6px">' + d.detalle.slice(1).map(esc).join("\\n") + "</div>" : "") +
    (d.enlace ? "" : '<p class="sub">Moodle no devolvió un enlace directo para esta acción.</p>');
}
`;

function pagina(titulo, codigo) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titulo}</title>
<style>${ESTILOS}</style>
</head>
<body>
<main id="raiz" aria-live="polite"><div class="vacio">Cargando…</div></main>
<script type="module">
${bibliotecaApp()}
${COMUN}
${codigo}
</script>
</body>
</html>`;
}

const PAGINAS = {
  vencimientos: ["Línea de tiempo", VENCIMIENTOS],
  notas: ["Resumen de calificaciones", NOTAS],
  cursos: ["Mis cursos", CURSOS],
  calendario: ["Calendario", CALENDARIO],
  participantes: ["Participantes", PARTICIPANTES],
  calificaciones: ["Calificaciones", CALIFICACIONES],
  tarea: ["Tarea", TAREA],
  asistencia: ["Asistencia", ASISTENCIA],
  inicio: ["Tu semana", INICIO],
  atrasados: ["Trabajos atrasados", ATRASADOS],
  curso: ["Curso", CURSO],
  mensajes: ["Mensajes", MENSAJES],
  conversacion: ["Conversación", CONVERSACION],
  anuncios: ["Anuncios", ANUNCIOS],
  discusion: ["Discusión", DISCUSION],
  notificaciones: ["Notificaciones", NOTIFICACIONES],
  grupos: ["Mis grupos", GRUPOS],
  previa: ["Vista previa", PREVIA],
  archivos: ["Mis archivos privados", ARCHIVOS],
  resultado: ["Acción hecha", RESULTADO],
};

const cache = new Map();
export function htmlWidget(clave) {
  if (!cache.has(clave)) cache.set(clave, pagina(...PAGINAS[clave]));
  return cache.get(clave);
}

/** Registra los recursos ui:// de los widgets en un servidor MCP. */
export function registrarWidgets(servidor) {
  for (const [clave, uri] of Object.entries(UI)) {
    registerAppResource(servidor, `widget-${clave}`, uri, { description: `Widget: ${PAGINAS[clave][0]}` }, async () => ({
      contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: htmlWidget(clave), _meta: { ui: { csp: {}, prefersBorder: true } } }],
    }));
  }
}
