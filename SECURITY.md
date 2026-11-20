# Seguridad

## Tu token

El token de la app móvil da acceso a tu cuenta de Moodle casi como tu contraseña.

- **Nunca** lo pegues en issues, pull requests, capturas de pantalla ni chats.
- Guárdalo solo en `.env` (ignorado por git y por el paquete `.mcpb`) o en los *secrets* de GitHub Actions.
- Si se filtró: Moodle → Preferencias → **Claves de seguridad** → restablece la clave del servicio
  móvil y genera una nueva con `npx moodle-student-bridge-token`.

## Qué hace y qué no hace este proyecto

- Solo **lee** datos de tu Moodle con tu propio token; no entrega tareas ni cambia nada.
- No envía tus datos a ningún servidor propio. Los únicos destinos son tu Moodle y, si activas los
  recordatorios, el servidor ntfy que elijas.
- En GitHub Actions no imprime nombres de tareas, cursos ni notas, porque los registros de un repo
  público son visibles para todos.

## Reportar una vulnerabilidad

Abre un [aviso de seguridad privado](../../security/advisories/new) en este repositorio en lugar de
un issue público. No incluyas tokens reales en el reporte.
