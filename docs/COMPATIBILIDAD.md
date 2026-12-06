# Compatibilidad entre universidades

Cada universidad tiene su versión de Moodle y decide qué funciones habilita para la app móvil. Por eso
una herramienta que funciona en un aula puede no estar disponible en otra.

## Cómo se adapta el Bridge

- **Al conectar**, el Bridge lee `core_webservice_get_site_info`: la versión de Moodle y la lista de
  funciones que admite tu token.
- **Oculta las herramientas que no funcionarían** en tu aula (por ejemplo `calificaciones` si tu
  universidad no habilitó el informe de notas para la app). Así el asistente no las intenta usar.
  Para verlas igual, pon `MOODLE_OCULTAR_NO_SOPORTADAS=0`.
- **`estado_conexion`** muestra qué funciona, qué falta y qué herramientas quedaron ocultas.
- **Mensajes claros**: si una función falla porque tu Moodle no la tiene, porque el profesor la
  restringió o por falta de permisos, el error lo dice, en vez de culpar al token.
- Si cambias de sitio (`cambiar_sitio`), se vuelve a ajustar la lista.
- Las acciones de escritura siguen el patrón **preparar → confirmar** en todos los sitios.

Requisito único: que tu universidad tenga habilitado el acceso desde la **app oficial de Moodle**.
Prueba rápida: si la app de Moodle funciona con tu aula, el Bridge también.

## Universidades probadas

| Universidad / institución | Versión de Moodle | Inicio de sesión | Qué funciona | Notas | Probado |
|---|---|---|---|---|---|
| Universidad Técnica de Ambato (UTA) | — | Microsoft (SSO) | Funciona (aula del autor del proyecto) | Falta completar la versión con `estado_conexion` | 2026 |

¿Probaste el Bridge en tu aula? Abre un issue con la plantilla **"Compatibilidad de mi aula"** y
pega el resultado de `estado_conexion` (sin tu nombre ni tu token). Lo agregamos a la tabla.

## Problemas conocidos

- **Asistencia** necesita el plugin `mod_attendance` en el aula; si no está, la herramienta avisa.
- **Archivos privados** solo funciona si la universidad los tiene activados.
- **Token con SSO** (Microsoft/Google): hoy hay que copiar el enlace `moodlemobile://token=…` desde
  una computadora. Ver [REMOTO.md](REMOTO.md#renovar-el-token-sin-tocar-la-configuración).
