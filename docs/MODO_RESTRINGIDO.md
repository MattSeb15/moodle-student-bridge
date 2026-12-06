# Modo restringido: cuestionarios / Restricted mode: quizzes

> 🇪🇸 **Léelo completo antes de activarlo.** 🇬🇧 English summary at the end.

## Para qué existe

El modo restringido existe para **desarrollo, investigación y demostración**: mostrar que un servidor
MCP puede manejar de principio a fin un flujo complejo de Moodle (iniciar un intento, navegar sus páginas,
guardar respuestas y enviarlo) con confirmaciones, límites y registro. **No existe para ayudarte a
responder evaluaciones**, y está diseñado para que no pueda hacerlo.

**Usos aceptables:**
- Cuestionarios de práctica que no cuentan para la nota.
- Un Moodle de pruebas propio (por ejemplo, en Docker) o un curso sandbox.
- Evaluaciones en las que el profesor haya autorizado expresamente, y por escrito, el uso de esta
  herramienta.

Cualquier otro uso es **decisión y responsabilidad exclusiva del estudiante**.

## Cómo impide que la IA te ayude

- **Modo ciego.** Durante un intento, el asistente **nunca recibe el enunciado ni el texto de las
  opciones**. Solo ve la estructura: número de pregunta, tipo, letras de las opciones (`a, b, c…`) y qué
  está marcado. Tú lees las preguntas en Moodle (la herramienta te da el enlace) y le dices qué letra
  marcar.
- **Sin sondeos.** No acepta coincidencias parciales y sus mensajes de error no muestran las opciones.
  Al confirmar una respuesta solo repite la letra; en emparejamiento y texto libre, ni eso.
- **Instrucciones al asistente.** Se le prohíbe pedirte que copies las preguntas, y si las pegas o las
  describes, no debe responderlas, sugerir, razonar ni dar pistas.
- **Aceptación de riesgos en cada intento.** Antes de generar el código para iniciar, la herramienta
  muestra los riesgos de abajo y exige que los aceptes expresamente (`acepto_riesgos`).
- **Llaves.** Desactivado por defecto: `MOODLE_MODO_RESTRINGIDO=1` + `MOODLE_ESCRITURA=1` +
  `MOODLE_ACEPTO_RESPONSABILIDAD=si`; en el servidor remoto además `MOODLE_REMOTO_ESCRITURA=1` y
  `MOODLE_REMOTO_RESTRINGIDO=1`. No se activa desde el formulario de Claude Desktop.
- **No esquiva nada.** Safe Exam Browser, ventana segura y supervisión (proctoring) bloquean el modo; la
  contraseña solo puede ser la que dio el profesor; si Moodle impide el acceso, se respeta.
- **Confirmación en dos pasos** para iniciar (consume un intento y arranca el reloj) y para enviar
  (definitivo). Todo queda en el historial local.

Ninguna barrera es perfecta: si copias las preguntas a otra IA por tu cuenta, este programa no puede
impedirlo. Eso es exactamente lo que los reglamentos académicos sancionan.

## Riesgos que asumes

1. **Sanciones académicas.** Muchas instituciones consideran falta grave usar IA o herramientas externas
   en una evaluación: anulación del examen, reprobar la materia, suspensión o expulsión, aunque la IA no
   haya respondido nada.
2. **Rastro en Moodle.** Los intentos hechos desde este puente quedan registrados como hechos por el
   servicio web / app móvil, con fecha, hora e IP. El profesor y la institución pueden verlo.
3. **Pérdida del intento.** Un fallo de red, de Moodle o de este programa puede dejar el intento
   incompleto o enviarlo con respuestas sin guardar. El reloj no se detiene. No hay garantía de
   funcionamiento (licencia MIT, software "tal cual").
4. **Datos a terceros.** Lo que escribas en el chat, incluidas tus respuestas, se envía al proveedor del
   asistente de IA. Copiar el contenido de un examen fuera de Moodle puede violar las normas del curso o
   los derechos del profesor.
5. **Responsabilidad.** Los autores y colaboradores no se hacen responsables de ningún uso de este modo
   ni de sus consecuencias. Al activarlo y aceptar los riesgos, asumes la responsabilidad total.

## Futuro

Está previsto que este modo quede disponible solo para ciertos usuarios cuando exista un plan premium,
con controles adicionales.

---

## English summary

Restricted mode exists **only for development, research and demonstrating** what an MCP server can do
with a complex Moodle workflow. It is designed **not** to help you answer: during an attempt the AI
**never receives the question text or the option text** ("blind mode"); it only sees question numbers,
types, option letters and what is marked. You read the questions in Moodle and tell it which letter to
mark. Every attempt requires explicit acceptance of the risks above (academic sanctions, Moodle logs
showing web-service use, losing the attempt, data sent to the AI provider). It is off by default, needs
three keys (five on the remote server), never bypasses Safe Exam Browser, secure window, proctoring or
passwords, and asks for confirmation to start and to submit. **Use is the student's sole
responsibility; the authors accept no liability.** Acceptable uses: practice quizzes, your own test
Moodle, or assessments where the teacher has explicitly authorised it in writing.
