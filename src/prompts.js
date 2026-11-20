// Comandos rápidos (prompts MCP). En los clientes que los soportan aparecen como atajos, p. ej. /semana o /como-voy.
// Cada prompt es una instrucción bien armada que combina varias herramientas.

import { z } from "zod";

const mensaje = (texto) => ({ messages: [{ role: "user", content: { type: "text", text: texto } }] });

const INTEGRIDAD =
  "Ayúdame a entender y organizarme; no redactes el trabajo por mí ni me des respuestas para copiar en una evaluación.";

export const PROMPTS = {
  semana: {
    titulo: "Mi semana",
    descripcion: "Plan de la semana: entregas, exámenes, clases y prioridades.",
    args: {},
    texto: () =>
      [
        "Organiza mi semana con mi Moodle:",
        "1. Usa `resumen_semanal` y `calendario` (7 días) para ver entregas, cuestionarios y clases.",
        "2. Usa `trabajos_atrasados` por si hay algo vencido que aún pueda entregar.",
        "3. Usa `asistencia` y avísame de las materias donde estoy cerca del 80 %.",
        "Luego dame: (a) una lista priorizada por urgencia e importancia, (b) un plan día por día con bloques de trabajo realistas,",
        "y (c) alertas (entregas grupales, tareas que no usan borrador, fechas de corte). Sé concreto y breve.",
      ].join("\n"),
  },
  "como-voy": {
    titulo: "¿Cómo voy?",
    descripcion: "Estado académico: notas de todas las materias, asistencia y trabajos atrasados.",
    args: {},
    texto: () =>
      [
        "Dime cómo voy este semestre:",
        "1. `resumen_notas` para las notas de todas las materias.",
        "2. `asistencia` para el porcentaje y las faltas que aún puedo tener.",
        "3. `trabajos_atrasados` para lo que tengo pendiente o perdido.",
        "Resume en una tabla por materia (nota, asistencia, pendientes) y señala las 2 o 3 materias que necesitan más atención, con una acción concreta para cada una.",
      ].join("\n"),
  },
  "ponme-al-dia": {
    titulo: "Ponme al día",
    descripcion: "Qué cambió en Moodle en las últimas horas o días.",
    args: { horas: z.string().optional().describe("Horas hacia atrás (por defecto 72)") },
    texto: ({ horas }) =>
      [
        `Ponme al día de lo que pasó en Moodle en las últimas ${Number(horas) || 72} horas:`,
        `1. \`novedades\` con horas=${Number(horas) || 72}.`,
        "2. `anuncios` de los profesores y `notificaciones` sin leer.",
        "3. `trabajos_atrasados` por si se me pasó algo.",
        "Agrupa por materia, destaca lo que requiere acción y dime qué hacer primero. Si hay materiales nuevos importantes, ofréceme resumirlos.",
      ].join("\n"),
  },
  "preparar-examen": {
    titulo: "Preparar examen",
    descripcion: "Guía de estudio y simulacro a partir de los materiales y tus intentos anteriores.",
    args: { curso: z.string().describe("Materia"), tema: z.string().optional().describe("Tema o unidad (opcional)") },
    texto: ({ curso, tema }) =>
      [
        `Ayúdame a preparar el examen de ${curso}${tema ? ` sobre "${tema}"` : ""}:`,
        `1. \`cuestionarios\` del curso para ver fechas, tiempo límite e intentos.`,
        "2. `revisar_intento` de los cuestionarios ya terminados para ver qué fallé.",
        `3. ${tema ? `\`buscar\` "${tema}" con en_archivos=true` : "`ver_curso`"} y lee los materiales relevantes con \`leer_archivo\` o \`ver_actividad\`.`,
        "4. Mira mis `calificaciones` en el curso.",
        "Dame: un resumen de los temas clave con fórmulas o conceptos, mis puntos débiles según intentos anteriores, un plan de repaso por días hasta el examen",
        "y un simulacro de 10 preguntas con las soluciones explicadas AL FINAL (no mezcladas).",
        INTEGRIDAD,
      ].join("\n"),
  },
  "revisar-tarea": {
    titulo: "Revisar tarea",
    descripcion: "Compara tu trabajo con el enunciado y la rúbrica antes de entregar.",
    args: { tarea: z.string().describe("Nombre o id de la tarea"), archivo: z.string().optional().describe("Ruta de tu archivo (opcional)") },
    texto: ({ tarea, archivo }) =>
      [
        `Revisa mi tarea "${tarea}" antes de entregarla:`,
        "1. `ver_tarea` para el enunciado, la rúbrica, las reglas de entrega (tipos de archivo, cantidad, grupal, borradores) y el estado actual.",
        "2. Lee los adjuntos del enunciado con `leer_archivo`.",
        archivo ? `3. Lee mi archivo: ${archivo}` : "3. Pídeme el archivo o el texto de mi trabajo si lo necesitas.",
        "Dame una lista de comprobación punto por punto de la rúbrica (✅ cumple / ⚠ incompleto / ❌ falta), qué puntos podría perder y cómo mejorarlo.",
        "Comprueba también que el archivo cumpla el tipo y tamaño permitidos. No entregues nada: solo revisa.",
        INTEGRIDAD,
      ].join("\n"),
  },
};

export function registrarPrompts(server) {
  for (const [nombre, p] of Object.entries(PROMPTS)) {
    server.registerPrompt(nombre, { title: p.titulo, description: p.descripcion, argsSchema: p.args }, async (args) => mensaje(p.texto(args ?? {})));
  }
}
