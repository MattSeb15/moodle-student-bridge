# Casos de uso de Moodle Student Bridge

Qué puedes hacer cuando Claude tiene acceso a tu Moodle, con ejemplos de cosas que puedes pedirle
tal cual. Claude decide solo qué herramientas usar y las combina; tú solo hablas normal.

> Los nombres, cursos y notas de este documento son **ficticios**.

**Índice**

1. [Organizar tu semana](#1-organizar-tu-semana)
2. [Entender una tarea a fondo](#2-entender-una-tarea-a-fondo)
3. [Estudiar con los materiales del curso](#3-estudiar-con-los-materiales-del-curso)
4. [Revisar tu trabajo antes de entregarlo](#4-revisar-tu-trabajo-antes-de-entregarlo)
5. [Entregar, editar y borrar con seguridad](#5-entregar-editar-y-borrar-con-seguridad)
6. [Notas y rendimiento](#6-notas-y-rendimiento)
7. [Exámenes y cuestionarios](#7-exámenes-y-cuestionarios)
8. [Trabajo en grupo y compañeros](#8-trabajo-en-grupo-y-compañeros)
9. [Avisos, notificaciones y mensajes](#9-avisos-notificaciones-y-mensajes)
10. [Recordatorios en el celular](#10-recordatorios-en-el-celular)
11. [Combinaciones avanzadas](#11-combinaciones-avanzadas)
12. [Lo que no puede hacer](#12-lo-que-no-puede-hacer)
13. [Buen uso](#13-buen-uso)

---

## 1. Organizar tu semana

### "¿Qué tengo pendiente?"

> **Tú:** ¿Qué tengo que entregar esta semana?

Claude usa `resumen_semanal` y te responde algo así:

> **Por entregar (5):**
> - 🔴 **Guía 6 – Arreglos y Listas** (Programación) — vence el domingo 23:59, faltan 2 días
> - **Informe de laboratorio 3** (Física) — lunes 07:00
> - **Diapositivas del proyecto** y **Informe del proyecto** (Lógica) — martes 10:00
>
> **⚠ Vencida sin entregar:** Guía 5 – Archivos (venció ayer).
>
> **Sin acción pendiente:** "Actividad en clase 3" no requiere entrega en línea.
>
> **Notificaciones nuevas:** te calificaron el "Taller 2" de Álgebra.

### Plan de estudio con prioridades

> **Tú:** Hazme un plan para esta semana. Tengo libre de 18:00 a 21:00 de lunes a viernes y el sábado
> por la mañana. Prioriza lo que vence antes y lo que vale más.

Claude cruza fechas (`proximos_vencimientos`), el peso de cada tarea (`ver_tarea`, `calificaciones`)
y tus horas libres, y te arma un horario bloque por bloque.

### ¿Qué hay de nuevo?

> **Tú:** ¿Qué cambió en mis cursos desde ayer?

`novedades` lista los materiales nuevos o actualizados, las tareas modificadas, las notas publicadas
y los foros con mensajes nuevos, agrupados por curso.

### Tu semana en el calendario

> **Tú:** Muéstrame mi calendario de la próxima semana, con clases y entregas.

> **Tú:** Exporta mis entregas y exámenes a Google Calendar.

`calendario` incluye las **clases** (sesiones de asistencia), entregas y cuestionarios. Puede guardar
un `.ics` con avisos 1 día y 3 h antes, o darte el **enlace de suscripción oficial de Moodle**, que se
mantiene actualizado solo.

### ¿Se me pasó algo?

> **Tú:** ¿Qué tengo atrasado? ¿Qué todavía puedo entregar aunque sea tarde?

`trabajos_atrasados` separa lo que **aún puedes entregar**, lo que dejaste **en borrador sin enviar**
y lo que **ya se perdió**.

### Lo urgente de hoy

> **Tú:** ¿Hay algo que venza en las próximas 24 horas?

> **Tú:** ¿Qué cuestionarios están abiertos ahora mismo?

---

## 2. Entender una tarea a fondo

### Enunciado, rúbrica y reglas de entrega en un solo lugar

> **Tú:** Explícame la tarea del proyecto de Física. ¿Qué piden exactamente y cómo la califican?

Con `ver_tarea`, Claude lee el enunciado, las **rúbricas en tabla**, los adjuntos y las reglas de entrega:

> **Proyecto del segundo parcial** — vence el lunes 08:00
> - Piden un informe en **PDF** sobre circuitos eléctricos: corriente, resistencia, potencia y
>   leyes de Kirchhoff, con 3 ejercicios resueltos por tema.
> - **Rúbrica del informe:** calidad de la información, organización, fuentes en **APA** y diagramas.
> - **Defensa oral:** 5 pts.
> - **Entrega:** 1 archivo `.pdf`, máx. 25 MB, **entrega grupal** (lo que suba uno vale para todo el grupo),
>   3 intentos como máximo.

### Lista de comprobación a partir de la rúbrica

> **Tú:** Convierte la rúbrica del proyecto en una lista de comprobación para no olvidarme de nada.

### Leer los archivos adjuntos

> **Tú:** La Guía 6 trae un PDF adjunto y enlaces a otros archivos de ejercicios. Léelos y dime
> cuántos ejercicios son en total y cómo debo nombrar cada archivo.

`leer_archivo` extrae el texto de **PDF, Word (.docx), PowerPoint (.pptx) y HTML**, así que Claude
puede leer las guías completas.

### ¿Se puede entregar o no?

Algunas tareas aparecen "abiertas" pero no aceptan entregas en línea. Claude te lo dice:

> **Tú:** ¿Tengo que subir algo en "Actividad en clase 3"?
>
> **Claude:** No. Esa tarea no requiere entrega en línea (se evalúa de otra forma, por ejemplo en
> clase). Está abierta solo para mostrar la fecha y los comentarios.

---

## 3. Estudiar con los materiales del curso

### Resúmenes

> **Tú:** Resume el PDF de "Leyes de Kepler" del curso de Física en una página, con las fórmulas clave.

> **Tú:** ¿Qué temas vimos en el segundo parcial de Física? Hazme un índice con los archivos de cada tema.

Claude recorre `ver_curso` (secciones, recursos y archivos) y lee lo que haga falta con `leer_archivo`.

### Practicar

> **Tú:** Con las diapositivas de "Campo eléctrico", hazme 10 preguntas de práctica con su solución
> al final.

> **Tú:** Explícame la ley de mallas como si no supiera nada y luego dame un ejercicio resuelto paso a paso.

### Aprender de tus errores

> **Tú:** ¿Qué fallé en el último cuestionario de Lógica? Explícame cada pregunta que tuve mal.

`revisar_intento` muestra cada pregunta con **tu respuesta marcada** y el puntaje. Si el profesor
oculta las respuestas correctas, Claude te lo dice y te explica el tema igualmente.

### Leer y bajar los materiales

> **Tú:** Lee el libro "Electrostática" del curso, capítulo 3.

> **Tú:** Descárgame todos los PDF del segundo parcial de Física.
> (Quedan en `Descargas/moodle-student-bridge/<curso>/<sección>/`; si los vuelves a pedir, solo baja lo nuevo.)

### ¿Dónde está ese tema?

> **Tú:** ¿En qué archivo de Física explican la ley de Ohm? Busca también dentro de los PDF.

`buscar` encuentra el tema en los nombres, en los foros y, con `en_archivos`, **dentro de los
documentos**, y te muestra el fragmento.

### Glosario y fórmulas

> **Tú:** Haz una hoja de fórmulas con todo lo de electrodinámica que aparezca en los materiales del curso.

### Encontrar algo concreto

> **Tú:** ¿En qué archivo del curso de Cálculo explican la regla de la cadena?

---

## 4. Revisar tu trabajo antes de entregarlo

Claude puede leer **tu** archivo local y la **rúbrica** de Moodle y compararlos.

> **Tú:** Revisa mi informe `C:\Users\ana\Documents\informe_fisica.pdf` contra la rúbrica del
> proyecto. Dime qué falta y qué puntos podría perder.

> **Claude:**
> - ✅ Corriente, resistencia y potencia están completas.
> - ⚠ "Potencia": tienes 2 ejercicios y piden 3.
> - ⚠ Leyes de Kirchhoff: falta la definición de **malla** con un ejemplo.
> - ⚠ Fuentes: 2 referencias no están en formato APA.
> - ⚠ La rúbrica premia los diagramas, y no hay ninguno de los circuitos.

### Requisitos de formato

> **Tú:** ¿Mi zip cumple lo que pide la Guía 6? Los archivos tienen que llamarse `arrays_ej1.java`, etc.

`preparar_entrega` comprueba el **tipo, el tamaño y la cantidad** de archivos permitidos **sin
entregar nada**, y Claude puede revisar además los nombres internos según el enunciado.

---

## 5. Entregar, editar y borrar con seguridad

> Requiere activar el [modo escritura](../README.md#modo-escritura-opcional).

Siempre en **dos pasos**: primero una vista previa con todo lo que va a pasar, y luego tu confirmación.

### Entregar

> **Tú:** Entrega `C:\Users\ana\Documents\GuiaAPE6.zip` en la Guía 6.
>
> **Claude:**
> **Preparar entrega: Guía 6 – Arreglos y Listas**
> - Estado actual: todavía no se han realizado envíos · Abierta: puedes entregar
> - Quedará así: 1 archivo, `GuiaAPE6.zip` (84 KB)
> - ⚠ Esta tarea **no usa borradores**: al guardar queda **enviada para calificar**.
> - Fecha límite de corte: domingo 23:59 (faltan 2 días).
>
> ¿Confirmo la entrega?
>
> **Tú:** Sí.
>
> **Claude:** ✔ Entrega guardada. Estado: enviado para calificar. Archivo en Moodle: `GuiaAPE6.zip`.

### Evita errores antes de que pasen

> **Tú:** Entrega `ejercicios.java` en la Guía 6.
>
> **Claude:** ⛔ No se puede: la tarea solo acepta `.zip` y archivos comprimidos (`.7z`, `.rar`,
> `.tar`, `.gz`…). ¿Quieres que te diga cómo comprimirlo?

Otros bloqueos y avisos que verás:

| Situación | Lo que te dice |
|---|---|
| Ya pasó la fecha de corte | ⛔ "Cerrada: Moodle ya no acepta entregas ni cambios" |
| Pasó la fecha de entrega, pero no la de corte | ⚠ "Quedará marcada como ENTREGA TARDÍA" |
| Entrega grupal | 👥 "Lo que hagas reemplaza la entrega de todo tu grupo" |
| Más archivos de los permitidos | ⛔ "Acepta como máximo 1 archivo y quedarían 2" |
| Archivo muy pesado o vacío | ⛔ "Pesa 30 MB; el máximo es 25 MB" / "está vacío" |
| Ya calificada | ⚠ "Modificarla puede hacer que el profesor la revise de nuevo" |
| Tarea con tiempo límite | ⏱ "Al confirmar se INICIA el temporizador" |
| Declaración de originalidad | 📜 Te la muestra y te pide aceptarla |
| Enviada y bloqueada | ⛔ "Solo el profesor puede reabrirla" |

### Editar

> **Tú:** Me equivoqué de archivo en el proyecto de Física, reemplázalo por `informe_final_v2.pdf`.
>
> **Claude:** … ⚠ Se **ELIMINARÁ** el archivo actual `informe_final.pdf`. 👥 Es una entrega
> **grupal**: cambia la entrega de todo tu grupo. ¿Confirmo?

También puedes **agregar** archivos a los que ya subiste (`modo: agregar`), siempre que la tarea lo permita.

### Borrar

> **Tú:** Borra mi entrega de la Guía 6, la voy a rehacer.
>
> **Claude:** Se eliminará `GuiaAPE6.zip`. Podrás volver a entregar solo hasta el domingo 23:59.
> No se puede deshacer. ¿Confirmo?

### Historial

> **Tú:** ¿Qué he entregado o cambiado desde Claude esta semana?

`historial_acciones` muestra todo lo que se ejecutó desde tu equipo.

---

## 6. Notas y rendimiento

> **Tú:** ¿Cómo voy en Física?

> **Claude:** Total del curso: 7,9/10.
> - Examen U1: 7,0/10 · Examen U2: 8,5/10 · Taller 1: 9,0/10
> - El profesor comentó en el Taller 1: "Buen planteamiento; revisa las unidades en el ejercicio 3."

> **Tú:** ¿Cuánto necesito en el examen final para llegar a 7?

> **Tú:** Compara mis notas en todas las materias y dime dónde estoy más flojo.

`resumen_notas` trae el total de todas tus materias en una sola llamada, de menor a mayor.

> **Tú:** ¿Ya calificaron mi proyecto? ¿Qué retroalimentación me dejó el profe?

---

## 7. Exámenes y cuestionarios

> **Tú:** ¿Cuándo abre el próximo examen de Lógica y cuánto tiempo dura?

> **Claude:** **Examen Unidad 4**: abre el miércoles 10:00, cierra a las 12:00, 45 minutos de
> tiempo límite, 1 intento.

> **Tú:** ¿Tengo algún cuestionario empezado sin terminar?

`cuestionarios` muestra las fechas de apertura y cierre, el tiempo límite, los intentos usados y tu
mejor nota, y avisa si dejaste un intento a medias.

> **Tú:** Prepárame para el examen de la Unidad 4: busca los materiales de esa unidad y hazme
> un simulacro de 15 preguntas.

---

## 8. Trabajo en grupo y compañeros

### ¿Con quién me tocó?

> **Tú:** ¿Con quién estoy en el grupo de Cálculo?

> **Claude:** **GRUPO 4** (5 integrantes): Ana Pérez (tú), Luis Mora, Carla Ruiz, Diego Vela y Sara León.

> **Tú:** ¿En qué grupos estoy en cada materia?

`mis_grupos` muestra tus grupos en todos los cursos con sus integrantes. En un curso puedes estar
en varios grupos a la vez (por ejemplo, uno por parcial).

### Participantes del curso

> **Tú:** ¿Quién es el profesor de Física y cuándo entró por última vez?

> **Tú:** ¿Cuántos estamos en Programación? ¿Hay alguien que se llame Diego?

> **Tú:** Pásame los correos de mi grupo de Física para coordinar el proyecto.

`participantes` muestra el rol y el último acceso al curso, y los correos solo si los pides.

> Por privacidad de Moodle, como estudiante **solo ves los integrantes de tus propios grupos**. Si
> preguntas por otro grupo, Claude te explica que no tiene permiso para verlo.

### Coordinar

> **Tú:** Revisa qué entregas grupales tenemos pendientes y escríbeme un mensaje para el grupo
> repartiendo las partes del proyecto.

---

## Asistencia

> **Tú:** ¿Cómo voy de asistencia? En mi universidad necesito 80 % para pasar.

> **Claude:**
> - ✅ **Química, segundo parcial:** 95 % · puedes faltar a 2 de las 6 clases que quedan.
> - 🟡 **Estadística, segundo parcial:** 82 % · solo puedes faltar a 1 más.
> - ⛔ **Historia, primer parcial:** 70 % · ya no se llega al 80 % aunque asistas a todo.
> - 📍 **Estadística:** hay una sesión abierta para marcar ahora (10:00–10:15).

> **Tú:** Márcame presente en la clase de ahora.
> (Modo escritura: Claude te muestra la sesión y el estado, y lo marca solo cuando confirmas.)

Con los recordatorios activados te llega un aviso antes de cada clase con asistencia, para no
perder la ventana de marcado.

> Marca "Presente" solo si realmente estás en clase.

## 9. Avisos, notificaciones y mensajes

> **Tú:** ¿Hay algo nuevo en Moodle desde ayer?

> **Tú:** ¿Algún profe publicó un anuncio sobre cambios de fecha?

> **Tú:** ¿Tengo mensajes sin leer de algún profesor?

- `notificaciones` lee la campana (notas publicadas, retroalimentación, recordatorios, confirmaciones
  de entrega) **sin marcarlas como leídas**.
- `anuncios` y `ver_discusion` leen los avisos de los profesores y los foros, con sus adjuntos.
- `mensajes` lee tus conversaciones.

Con el modo escritura:

> **Tú:** Mándame una nota a mí mismo: "Llevar la calculadora el jueves".
> (Va a tus **notas personales** de Moodle, que solo ves tú.)

> **Tú:** Escríbele al profe de Física preguntando si el informe puede ir en formato IEEE en lugar de APA.
> (Claude te muestra el texto y a quién va **antes** de enviarlo.)

> **Tú:** Responde en el foro "Experimento de laboratorio" con un resumen de mi experimento.

---

## 10. Recordatorios en el celular

Con [ntfy](../README.md#3-recordatorios-en-el-celular-opcional) recibes notificaciones push
**sin abrir Claude ni Moodle**, aunque tu PC esté apagada:

- ⏰ **24 h antes** de cada entrega pendiente: *"Guía 6 – faltan 24 h"*.
- 🚨 **3 h antes**: *"Informe de laboratorio – faltan 3 h"* (prioridad alta).
- 📝 Cuando **publican una nota** o retroalimentación.
- 📚 **Cada mañana**: *"4 entregas esta semana (1 urgente)"*.

Cuando entregas algo, deja de avisarte.

---

## 11. Combinaciones avanzadas

Lo más potente es combinar varias herramientas en un solo pedido:

### "Modo semana de exámenes"

> **Tú:** Tengo exámenes la próxima semana. Revisa qué cuestionarios abren, qué temas entran según
> el curso, mis notas anteriores en esas materias y hazme un plan de repaso priorizando donde voy peor.

### "Ponme al día"

> **Tú:** Estuve enfermo 4 días. ¿Qué me perdí? Anuncios, materiales nuevos, tareas que vencieron
> y lo que todavía llego a entregar.

### "Antes de dormir"

> **Tú:** ¿Hay algo que venza mañana antes de las 12? Si ya lo entregué, confírmame que está bien
> subido y con el archivo correcto.

### "Del enunciado a la entrega"

> **Tú:** Lee la Guía 6, explícame los ejercicios, revisa mi carpeta `C:\Users\ana\guia6\` para ver
> si están todos con el nombre correcto, y cuando esté completo comprímela y prepárame la entrega.

### "Reporte del semestre"

> **Tú:** Hazme un reporte de todas mis materias: notas, entregas a tiempo o tarde y lo que queda
> pendiente para cerrar el semestre.

---

## 12. Lo que no puede hacer

- **Ver los integrantes de grupos ajenos** ni datos que Moodle oculta a los estudiantes.
- **Resolver cuestionarios** por ti: no tiene herramientas para responder exámenes.
- **Reabrir una entrega** ya enviada y bloqueada, ni dar prórrogas: eso solo lo hace el profesor.
- **Saltarse las reglas de Moodle**: si Moodle no permite algo (fecha de corte, tipo de archivo), el
  MCP tampoco lo hace.
- **Funcionar sin la app móvil habilitada** en tu universidad.

---

## 13. Buen uso

- Úsalo para **entender, organizarte y revisar**. El trabajo que entregas tiene que ser tuyo: muchas
  universidades revisan con herramientas antiplagio (como Compilatio o Turnitin).
- **Lee siempre la vista previa** antes de confirmar una entrega, sobre todo si es grupal o tardía.
- **Tu token es como tu contraseña**: no lo compartas ni lo pegues en chats. Ver [SECURITY.md](../SECURITY.md).
