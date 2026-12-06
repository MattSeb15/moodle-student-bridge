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

### Opción B — Render con un clic (recomendado)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/MattSeb15/moodle-student-bridge)

1. Crea una cuenta en [Render](https://render.com) (gratis) y pulsa el botón.
2. Render lee `render.yaml`, construye el `Dockerfile` y te pide los secretos: `MOODLE_URL`,
   `MOODLE_TOKEN` y `MOODLE_REMOTO_CLAVE`. Pégalos desde tu `.env`.
3. Cuando termine, tu servidor queda en `https://<nombre>.onrender.com`. La URL pública se detecta sola
   (no hace falta `MOODLE_REMOTO_URL_PUBLICA`) y solo se aceptan peticiones a ese dominio.
4. Tu conector: `https://<nombre>.onrender.com/mcp/<MOODLE_REMOTO_CLAVE>`.

> El plan gratuito de Render "duerme" el servicio tras ~15 minutos sin uso: la primera pregunta después
> puede tardar unos 30–60 s mientras despierta. Los enlaces de descarga pendientes se pierden al dormir.

### Opción C — Otra nube con Docker

El repo incluye un `Dockerfile`. En cualquier servicio que ejecute contenedores (Render, Railway,
Fly.io, un VPS…), configura estas variables **como secretos**:

| Variable | Valor |
|---|---|
| `MOODLE_URL` | `https://moodle.tu-universidad.edu` |
| `MOODLE_TOKEN` | tu token |
| `MOODLE_REMOTO_CLAVE` | la clave del paso 1 |
| `MOODLE_TZ` | p. ej. `America/Guayaquil` |
| `MOODLE_REMOTO_URL_PUBLICA` | `https://mi-moodle.onrender.com` (para los enlaces de archivos) |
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

## Archivos desde el celular

El servidor no puede ver los archivos de tu celular ni guardar cosas en él: en remoto las descargas van
por **enlaces temporales** que Claude te muestra en el chat, y las entregas se suben en Moodle. Necesitas configurar
`MOODLE_REMOTO_URL_PUBLICA` con la dirección https de tu servidor.

**Descargar** (`descargar_materiales`, `leer_archivo`, calendario `.ics`):

> **Tú:** Pásame los PDF del segundo parcial de Física.
> **Claude:** 📦 Descargar todo en un ZIP · 📄 Leyes de Kepler.pdf · …

Al abrir el enlace, tu servidor pide el archivo a Moodle y te lo entrega: el token nunca sale del
servidor ni aparece en el enlace. Los enlaces son de **un solo uso** y caducan a los **15 minutos**.

**Entregar** (modo escritura en remoto):

1. *"Quiero entregar mi informe en el proyecto de Física"* → Claude te da el enlace 📤 de la tarea en
   Moodle, abierta en modo entrega (`…/mod/assign/view.php?id=…&action=editsubmission`).
2. Lo abres, inicias sesión si hace falta (Microsoft, Google o usuario y contraseña, como siempre) y
   subes el archivo **en Moodle**. Moodle aplica sus propias reglas: tipos, tamaño, cantidad y
   declaración de entrega.
3. Tu archivo nunca pasa por el servidor del Bridge. Después puedes pedirle a Claude *"revisa mi
   entrega"* (`ver_tarea`) para confirmar que quedó.

El texto en línea sí se puede entregar desde el chat (`preparar_entrega` con `texto`), con vista previa
y confirmación.

**Alternativa — "Mis archivos privados" de Moodle:** si tu Moodle los tiene, sube el archivo desde la
app oficial de Moodle (Archivos privados) y pide *"entrega el archivo X de mis archivos privados"*
(`archivos_privados` + `preparar_entrega` con `privados`). Esto también funciona en modo local.

## Renovar el token sin tocar la configuración

Cuando el token caduca, cualquier herramienta te lo avisa. Pídele a Claude **"conecta Moodle"**: la
herramienta `conectar_moodle` te da un enlace temporal (15 min, un solo uso) a la página **Conectar
Moodle** de tu servidor.

- **Si tu universidad usa Microsoft, Google u otro SSO:** la página tiene un botón para iniciar sesión.
  Después Moodle intenta abrir la app oficial con un enlace `moodlemobile://token=…`: cópialo (en Chrome
  o Edge aparece en F12 → Console como *Failed to launch 'moodlemobile://…'*) y pégalo en la página. El
  servidor comprueba que el enlace venga de ese mismo inicio de sesión. Desde el celular el navegador no
  muestra ese enlace: hazlo desde una computadora.
- **Si tu Moodle tiene usuario y contraseña:** la página los pide. La contraseña solo se usa para pedirle
  el token a Moodle; no se guarda.
- Si el inicio de sesión es de **otra cuenta**, se rechaza salvo que marques la casilla.

El token nuevo se usa **al instante**. Para que sobreviva a reinicios:

- **Render:** crea una API key (Account Settings → API Keys) y agrégala como `RENDER_API_KEY` en
  Environment. El servidor actualiza `MOODLE_TOKEN` y lanza un redeploy solo.
  ⚠ La API key de Render da acceso a toda tu cuenta de Render: guárdala solo ahí.
- **Docker en otro lado:** `MOODLE_DATOS=/datos` con un volumen persistente (se guarda en `token.json`).
- Sin ninguna de las dos, el token nuevo dura hasta el próximo reinicio.

Si Claude no puede responder, la página también está en `https://tu-dominio/conectar/<MOODLE_REMOTO_CLAVE>`.
La URL del conector de claude.ai **no cambia**.

## Qué cambia en remoto

| | Local | Remoto |
|---|---|---|
| Herramientas de lectura, asistencia, comandos rápidos | ✅ | ✅ |
| `descargar_materiales` | guarda en Descargas | 🔗 enlace a ZIP y a cada archivo |
| `leer_archivo` | texto + guarda en Descargas | texto + 🔗 enlace al original |
| Exportar `.ics` | guarda el archivo | 🔗 enlace (o `suscripcion=true`, que se actualiza solo) |
| Entregar archivos | rutas de tu PC o archivos privados | 📤 enlace de entrega en Moodle o archivos privados |
| Modo escritura | `MOODLE_ESCRITURA=1` | además `MOODLE_REMOTO_ESCRITURA=1` |
| Modo restringido (cuestionarios) | sus tres llaves | además `MOODLE_REMOTO_ESCRITURA=1` y `MOODLE_REMOTO_RESTRINGIDO=1` |

## Seguridad

- **Solo lectura por defecto.** En remoto, la escritura exige **dos** variables: `MOODLE_ESCRITURA=1`
  y `MOODLE_REMOTO_ESCRITURA=1`. Aun así, cada acción pide vista previa y tu confirmación.
- La clave se compara en tiempo constante; una clave incorrecta da el mismo 404 que cualquier ruta
  inexistente.
- Límite de 120 peticiones por minuto por IP (`MOODLE_REMOTO_LIMITE`) y 1 MB por petición.
- Las sesiones caducan tras 30 minutos sin uso.
- Los registros nunca muestran la clave (salvo una temporal) ni el contenido de las peticiones.
- Enlaces de descarga: identificador aleatorio de 144 bits, de un solo uso, caducan a los 15 min, solo
  archivos de tu propio Moodle. No compartas los enlaces mientras estén vigentes.
- El servidor no recibe archivos: las entregas se suben directamente en Moodle.
- Si se filtra la URL: cambia `MOODLE_REMOTO_CLAVE`, reinicia y actualiza el conector. Si crees que
  también se expuso tu token de Moodle, regénéralo.

## Variables

| Variable | Uso |
|---|---|
| `MOODLE_REMOTO_CLAVE` | Clave secreta de la URL (≥ 32 caracteres) |
| `MOODLE_REMOTO_URL_PUBLICA` | Dirección https de tu servidor, para los enlaces de archivos (en Render, Railway y Fly se detecta sola) |
| `PORT` / `MOODLE_REMOTO_PUERTO` | Puerto (por defecto 3000) |
| `HOST` / `MOODLE_REMOTO_HOST` | Interfaz (por defecto `127.0.0.1`; en contenedores `0.0.0.0`) |
| `MOODLE_REMOTO_HOSTS` | Dominios permitidos en la cabecera Host (anti DNS rebinding) |
| `MOODLE_REMOTO_LIMITE` | Peticiones por minuto por IP (por defecto 120) |
| `RENDER_API_KEY` | Para guardar en Render el token renovado desde la página Conectar Moodle |
| `MOODLE_DATOS` | Carpeta persistente para guardar el token renovado (Docker con volumen) |
| `MOODLE_REMOTO_ESCRITURA` | `1` para permitir escritura en remoto (además de `MOODLE_ESCRITURA=1`) |
| `MOODLE_REMOTO_RESTRINGIDO` | `1` para permitir el modo restringido en remoto (además de sus tres llaves y la escritura remota) |
