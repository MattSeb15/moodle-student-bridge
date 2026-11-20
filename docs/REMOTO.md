# Modo remoto: usar el MCP desde claude.ai y el celular

En modo remoto, moodle-student-bridge corre como un servidor web y lo conectas a **claude.ai** como un
*conector personalizado*. Así lo puedes usar desde el navegador y desde la **app de Claude en el
celular**, sin tener la computadora encendida (si lo despliegas en la nube).

> Necesitas que tu plan de Claude permita agregar **conectores personalizados**. Los conectores que
> agregas en claude.ai también aparecen en la app móvil.

## Cómo funciona

```
claude.ai / app móvil ──HTTPS──▶ tu servidor (moodle-student-bridge --http) ──▶ tu Moodle
                         URL con clave secreta          tu token se queda aquí
```

- Es un servidor **para ti**: tu token de Moodle vive solo en el servidor, nunca viaja a claude.ai.
- La URL lleva una **clave secreta** larga: `https://tu-dominio/mcp/<MOODLE_REMOTO_CLAVE>`.
  Quien tenga la URL puede usar tu Moodle (en solo lectura, salvo que actives la escritura):
  **trátala como una contraseña**.

## 1. Genera tu clave

```bash
npx moodle-student-bridge --http --nueva-clave
# MOODLE_REMOTO_CLAVE=...
```

Guárdala en tu `.env` junto a `MOODLE_URL` y `MOODLE_TOKEN`.

## 2. Elige dónde correrlo

### Opción A — Tu computadora + un túnel (rápido para probar)

```bash
npm run remoto                       # escucha en http://127.0.0.1:3000
cloudflared tunnel --url http://localhost:3000
```

`cloudflared` te da una URL `https://algo.trycloudflare.com`. Tu conector será:

```
https://algo.trycloudflare.com/mcp/<MOODLE_REMOTO_CLAVE>
```

Los túneles rápidos cambian de URL en cada arranque y solo funcionan con la PC encendida. Para algo
fijo, usa un túnel con nombre de Cloudflare o la opción B.

### Opción B — En la nube con Docker (siempre disponible)

El repo incluye un `Dockerfile`. En cualquier servicio que ejecute contenedores (Render, Railway,
Fly.io, un VPS…), configura estas variables **como secretos**:

| Variable | Valor |
|---|---|
| `MOODLE_URL` | `https://moodle.tu-universidad.edu` |
| `MOODLE_TOKEN` | tu token |
| `MOODLE_REMOTO_CLAVE` | la clave del paso 1 |
| `MOODLE_TZ` | p. ej. `America/Guayaquil` |
| `MOODLE_REMOTO_HOSTS` | tu dominio, p. ej. `mi-moodle.onrender.com` (protección extra) |

```bash
docker build -t moodle-student-bridge .
docker run -p 3000:3000 --env-file .env moodle-student-bridge
```

El contenedor corre sin root, expone `/salud` para los chequeos y escucha en el puerto `PORT`.

> Algunos servicios gratuitos "duermen" el contenedor tras un rato sin uso: la primera respuesta puede tardar.

## 3. Conéctalo en claude.ai

1. claude.ai → **Configuración → Conectores → Agregar conector personalizado**.
2. Nombre: `Moodle`. URL: `https://tu-dominio/mcp/<MOODLE_REMOTO_CLAVE>`.
3. Listo: pregúntale *"¿qué tengo que entregar esta semana?"* desde la web o desde la app.

## Qué cambia en remoto

| | Local | Remoto |
|---|---|---|
| Herramientas de lectura, asistencia, comandos rápidos | ✅ | ✅ |
| `descargar_materiales` | ✅ | ❌ (bajaría al servidor, no a tu celular) |
| Exportar `.ics` | ✅ | ❌ → usa `suscripcion=true` del calendario |
| Entregar **archivos** | ✅ | ❌ (el servidor no ve tus archivos); el texto en línea sí |
| Modo escritura | `MOODLE_ESCRITURA=1` | además `MOODLE_REMOTO_ESCRITURA=1` |

## Seguridad

- **Solo lectura por defecto.** En remoto, la escritura exige **dos** variables: `MOODLE_ESCRITURA=1`
  y `MOODLE_REMOTO_ESCRITURA=1`. Aun así, cada acción pide vista previa y tu confirmación.
- La clave se compara en tiempo constante; una clave incorrecta da el mismo 404 que cualquier ruta
  inexistente.
- Límite de 120 peticiones por minuto por IP (`MOODLE_REMOTO_LIMITE`) y 1 MB por petición.
- Las sesiones caducan tras 30 minutos sin uso.
- Los registros nunca muestran la clave (salvo una temporal) ni el contenido de las peticiones.
- Si se filtra la URL: cambia `MOODLE_REMOTO_CLAVE`, reinicia y actualiza el conector. Si crees que
  también se expuso tu token de Moodle, regénéralo.

## Variables

| Variable | Uso |
|---|---|
| `MOODLE_REMOTO_CLAVE` | Clave secreta de la URL (≥ 32 caracteres) |
| `PORT` / `MOODLE_REMOTO_PUERTO` | Puerto (por defecto 3000) |
| `HOST` / `MOODLE_REMOTO_HOST` | Interfaz (por defecto `127.0.0.1`; en contenedores `0.0.0.0`) |
| `MOODLE_REMOTO_HOSTS` | Dominios permitidos en la cabecera Host (anti DNS rebinding) |
| `MOODLE_REMOTO_LIMITE` | Peticiones por minuto por IP (por defecto 120) |
| `MOODLE_REMOTO_ESCRITURA` | `1` para permitir escritura en remoto (además de `MOODLE_ESCRITURA=1`) |
