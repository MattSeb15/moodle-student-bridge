/**
 * Anotaciones MCP de cada herramienta: título legible y si lee o modifica algo.
 *
 * - `readOnlyHint: true`: no cambia nada en Moodle ni en el equipo. Las `preparar_*` también lo son: solo
 *   devuelven una vista previa y un código; el cambio real lo hace `confirmar`.
 * - `destructiveHint`: solo cuenta cuando `readOnlyHint` es false. true = puede borrar o sobrescribir algo.
 *
 * El directorio de Claude exige `title` y `readOnlyHint` o `destructiveHint` en todas las herramientas
 * (test/anotaciones.test.js lo comprueba).
 */
const LECTURA = { readOnlyHint: true };
const CAMBIA = { readOnlyHint: false, destructiveHint: false };
const DESTRUYE = { readOnlyHint: false, destructiveHint: true };

export const ANOTACIONES = {
  // Lectura
  quien_soy: { title: "Quién soy en Moodle", ...LECTURA },
  listar_cursos: { title: "Mis cursos", ...LECTURA },
  proximos_vencimientos: { title: "Próximos vencimientos", ...LECTURA },
  resumen_semanal: { title: "Resumen de la semana", ...LECTURA },
  notificaciones: { title: "Notificaciones", ...LECTURA },
  mensajes: { title: "Mensajes", ...LECTURA },
  anuncios: { title: "Anuncios del curso", ...LECTURA },
  ver_discusion: { title: "Ver discusión del foro", ...LECTURA },
  cuestionarios: { title: "Cuestionarios", ...LECTURA },
  listar_tareas: { title: "Tareas del curso", ...LECTURA },
  ver_tarea: { title: "Ver tarea", ...LECTURA },
  ver_curso: { title: "Ver curso", ...LECTURA },
  leer_archivo: { title: "Leer archivo", ...LECTURA },
  calificaciones: { title: "Calificaciones", ...LECTURA },
  participantes: { title: "Participantes", ...LECTURA },
  mis_grupos: { title: "Mis grupos", ...LECTURA },
  estado_conexion: { title: "Estado de la conexión", ...LECTURA },
  revisar_intento: { title: "Revisar intento", ...LECTURA },
  ver_actividad: { title: "Ver actividad", ...LECTURA },
  novedades: { title: "Novedades", ...LECTURA },
  buscar: { title: "Buscar en Moodle", ...LECTURA },
  calendario: { title: "Calendario", ...LECTURA },
  resumen_notas: { title: "Resumen de notas", ...LECTURA },
  trabajos_atrasados: { title: "Trabajos atrasados", ...LECTURA },
  ver_conversacion: { title: "Ver conversación", ...LECTURA },
  archivos_privados: { title: "Mis archivos privados", ...LECTURA },
  asistencia: { title: "Asistencia", ...LECTURA },
  historial_acciones: { title: "Historial de acciones", ...LECTURA },
  sitios: { title: "Sitios Moodle", ...LECTURA },
  conectar_moodle: { title: "Conectar Moodle", ...LECTURA },

  // No tocan Moodle, pero cambian algo local (archivos descargados, sitio activo)
  descargar_materiales: { title: "Descargar materiales", ...CAMBIA },
  cambiar_sitio: { title: "Cambiar de sitio Moodle", ...CAMBIA },

  // Escritura en dos pasos: preparar_* (vista previa) y confirmar (ejecuta)
  preparar_entrega: { title: "Preparar entrega", ...LECTURA },
  preparar_borrado_entrega: { title: "Preparar borrado de entrega", ...LECTURA },
  preparar_mensaje: { title: "Preparar mensaje", ...LECTURA },
  preparar_publicacion_foro: { title: "Preparar publicación en foro", ...LECTURA },
  preparar_edicion_foro: { title: "Preparar edición en foro", ...LECTURA },
  preparar_borrado_foro: { title: "Preparar borrado en foro", ...LECTURA },
  preparar_asistencia: { title: "Preparar marcar asistencia", ...LECTURA },
  confirmar: { title: "Confirmar acción en Moodle", ...DESTRUYE },

  // Modo restringido (solo desarrollo y demostración)
  restringido_ver_cuestionario: { title: "Ver cuestionario (restringido)", ...LECTURA },
  restringido_preparar_intento: { title: "Preparar intento (restringido)", ...LECTURA },
  restringido_ver_preguntas: { title: "Ver estructura del intento (restringido)", ...LECTURA },
  restringido_marcar: { title: "Marcar respuesta (restringido)", ...DESTRUYE },
  restringido_preparar_envio: { title: "Preparar envío del intento (restringido)", ...LECTURA },
};

/** Anotaciones de una herramienta; lanza si falta, para que no se publique una herramienta sin ellas. */
export function anotacionesDe(nombre) {
  const a = ANOTACIONES[nombre];
  if (!a) throw new Error(`Falta la anotación de la herramienta "${nombre}" en src/anotaciones.js`);
  return a;
}
