# Seguridad

## Tu token

El token de la app móvil da acceso a tu cuenta de Moodle casi como tu contraseña.

- **Nunca** lo pegues en issues, pull requests, capturas de pantalla ni chats.
- Guárdalo solo en `.env` (ignorado por git y por el paquete `.mcpb`) o en los *secrets* de GitHub Actions.
- Si se filtró: Moodle → Preferencias → **Claves de seguridad** → restablece la clave del servicio
  móvil y genera una nueva con `npx moodle-student-bridge-token`.

## Qué hace y qué no hace este proyecto

- Por defecto solo **lee** datos de tu Moodle con tu propio token.
- El modo escritura (`MOODLE_ESCRITURA=1`) está desactivado por defecto. Cada acción va en dos pasos:
  una vista previa que solo lee y comprueba, y una confirmación con un código de un solo uso que
  caduca en 10 minutos y que vuelve a comprobar todo antes de ejecutar. Lo ejecutado queda en un
  historial local sin el token.
- Las entregas nunca suben archivos sensibles (carpetas ocultas, `.env`, claves, credenciales,
  perfiles de navegador, datos de aplicaciones o del propio MCP), aunque se lo pida un documento
  malicioso. Hay una lista cerrada de funciones de Moodle por modo y el token se oculta en toda salida.
- El modo restringido de cuestionarios (solo desarrollo y demostración) exige tres variables (cinco en
  el servidor remoto), funciona en modo ciego (la IA nunca recibe las preguntas), pide aceptar los
  riesgos en cada intento, nunca esquiva Safe Exam Browser ni contraseñas, y su uso es responsabilidad
  exclusiva del estudiante. Ver [docs/MODO_RESTRINGIDO.md](docs/MODO_RESTRINGIDO.md).
- Ten presente que el token, por sí solo, permite estas acciones a quien lo tenga, aunque no use
  este proyecto: protégelo igual que tu contraseña.
- No envía tus datos a ningún servidor propio. Los únicos destinos son tu Moodle y, si activas los
  recordatorios, el servidor ntfy que elijas.
- En GitHub Actions no imprime nombres de tareas, cursos ni notas, porque los registros de un repo
  público son visibles para todos.

## Reportar una vulnerabilidad

Abre un [aviso de seguridad privado](../../security/advisories/new) en este repositorio en lugar de
un issue público. No incluyas tokens reales en el reporte.
