# Usarlo con otros asistentes (Gemini, ChatGPT, Ollama, VS Code…)

moodle-student-bridge es un servidor **MCP estándar**: funciona con cualquier cliente que hable
[Model Context Protocol](https://modelcontextprotocol.io), no solo con Claude. Claude es el cliente
principal y el más probado; el resto también funciona, pero cada uno tiene sus particularidades.

## Dos formas de conectarlo

| | **Local** (stdio) | **Remoto** (HTTP) |
|---|---|---|
| Cómo corre | El cliente lo arranca en tu PC | En tu servidor (Render, Docker, túnel) — ver [REMOTO.md](REMOTO.md) |
| Configuración | `command: npx`, `args: ["-y", "moodle-student-bridge"]` + `env` | URL `https://tu-dominio/mcp/<MOODLE_REMOTO_CLAVE>` |
| Sirve para | Apps de escritorio, editores, CLIs | Chats web y móviles (claude.ai, ChatGPT), Open WebUI |

Variables mínimas en modo local: `MOODLE_URL` y `MOODLE_TOKEN` (obtén el token con
`npx moodle-student-bridge-token`). Opcionales: `MOODLE_TZ`, `MOODLE_ESCRITURA`, `MOODLE_ANONIMO`…
(lista completa en el [README](../README.es.md#variables-de-entorno)).

> **Windows:** si un cliente no encuentra `npx`, usa `"command": "cmd"` y
> `"args": ["/c", "npx", "-y", "moodle-student-bridge"]`.

## Resumen por cliente

| Cliente | Local | Remoto | Comandos rápidos (prompts) |
|---|---|---|---|
| Claude Desktop / Claude Code / claude.ai | ✅ | ✅ | ✅ |
| ChatGPT (web y app) | — | ✅ | — |
| Gemini CLI | ✅ | ✅ | ✅ |
| VS Code (GitHub Copilot) | ✅ | ✅ | ✅ |
| Cursor / Windsurf | ✅ | ✅ | depende de la versión |
| LM Studio (modelos locales) | ✅ | ✅ | — |
| Open WebUI (Ollama u otros) | — | ✅ | — |
| Ollama por terminal (`ollmcp`, oterm) | ✅ | ✅ | — |
| OpenAI Codex CLI | ✅ | — | — |

Los comandos rápidos (`/semana`, `/como-voy`…) son *prompts* MCP: si tu cliente no los muestra, pídelo
con palabras ("organiza mi semana con Moodle") y el modelo usará las mismas herramientas.

---

## Gemini CLI

Archivo `~/.gemini/settings.json` (global) o `.gemini/settings.json` (en un proyecto):

```json
{
  "mcpServers": {
    "moodle": {
      "command": "npx",
      "args": ["-y", "moodle-student-bridge"],
      "env": {
        "MOODLE_URL": "https://moodle.tu-universidad.edu",
        "MOODLE_TOKEN": "tu_token",
        "MOODLE_TZ": "America/Guayaquil"
      }
    }
  }
}
```

Remoto (tu servidor de Render u otro):

```json
{
  "mcpServers": {
    "moodle": { "httpUrl": "https://tu-dominio/mcp/<MOODLE_REMOTO_CLAVE>", "timeout": 60000 }
  }
}
```

Comprueba con `gemini mcp list`. El `timeout` alto ayuda si tu servidor gratuito "duerme".

## ChatGPT (web y app)

ChatGPT solo usa servidores **remotos**, así que primero despliega el [modo remoto](REMOTO.md).

1. Configuración → **Apps y conectores** (o *Connectors*) → **Avanzado** → activa el **modo
   desarrollador** si tu cuenta lo pide.
2. **Crear** conector: nombre `Moodle`, URL `https://tu-dominio/mcp/<MOODLE_REMOTO_CLAVE>`,
   autenticación **Sin autenticación** (la clave secreta ya va en la URL).
3. En un chat, activa el conector y pregunta *"¿qué tengo que entregar esta semana?"*.

Los menús y los planes que lo permiten cambian a menudo: si no ves la opción, revisa la
[guía oficial de OpenAI](https://developers.openai.com/api/docs/guides/developer-mode).

## VS Code (GitHub Copilot, modo agente)

Archivo `.vscode/mcp.json` del proyecto (o `MCP: Add Server` desde la paleta de comandos):

```json
{
  "servers": {
    "moodle": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "moodle-student-bridge"],
      "env": { "MOODLE_URL": "https://moodle.tu-universidad.edu", "MOODLE_TOKEN": "${input:moodle-token}" }
    }
  },
  "inputs": [{ "id": "moodle-token", "type": "promptString", "description": "Token de Moodle", "password": true }]
}
```

Con `inputs`, VS Code te pide el token una vez y lo guarda cifrado, sin escribirlo en el archivo.
Remoto: `"moodle": { "type": "http", "url": "https://tu-dominio/mcp/<MOODLE_REMOTO_CLAVE>" }`.

## Cursor, Windsurf y LM Studio

Usan el mismo formato `mcpServers`:

- **Cursor:** `~/.cursor/mcp.json` (global) o `.cursor/mcp.json` (proyecto).
- **Windsurf:** `~/.codeium/windsurf/mcp_config.json`.
- **LM Studio:** pestaña *Program* → *Install* → *Edit mcp.json*.

```json
{
  "mcpServers": {
    "moodle": {
      "command": "npx",
      "args": ["-y", "moodle-student-bridge"],
      "env": { "MOODLE_URL": "https://moodle.tu-universidad.edu", "MOODLE_TOKEN": "tu_token" }
    }
  }
}
```

Remoto: `"moodle": { "url": "https://tu-dominio/mcp/<MOODLE_REMOTO_CLAVE>" }`.

## Ollama y modelos locales

Ollama ejecuta los modelos, pero **no es un cliente MCP por sí mismo**: se usa con una interfaz que sí
lo es.

**Open WebUI** (solo HTTP): corre el servidor en modo remoto en tu propia PC y agrégalo en Open WebUI.

```bash
npm run remoto        # o: npx moodle-student-bridge --http   → http://127.0.0.1:3000/mcp/<clave>
```

En Open WebUI (v0.6.31+): *Configuración de administrador → Herramientas / External Tools* → agregar
conexión de tipo **MCP (Streamable HTTP)** — no "OpenAPI" — con la URL
`http://127.0.0.1:3000/mcp/<MOODLE_REMOTO_CLAVE>`. Si Open WebUI corre en Docker, usa
`http://host.docker.internal:3000/…` y arranca el servidor con `HOST=0.0.0.0`.

**Por terminal** con [`ollmcp`](https://pypi.org/project/mcp-client-for-ollama/) (mcp-client-for-ollama):
acepta un archivo JSON con `mcpServers` (el mismo formato de arriba) o la URL del modo remoto.

**Elige un modelo con buen uso de herramientas** (por ejemplo, de las familias Qwen 2.5/3 o Llama 3.1+).
Los modelos pequeños a veces llaman mal a las herramientas o ignoran instrucciones.

## OpenAI Codex CLI

`~/.codex/config.toml`:

```toml
[mcp_servers.moodle]
command = "npx"
args = ["-y", "moodle-student-bridge"]
env = { MOODLE_URL = "https://moodle.tu-universidad.edu", MOODLE_TOKEN = "tu_token" }
```

---

## Seguridad con otros asistentes

- **Modo escritura:** cada acción necesita vista previa y un código de confirmación, y el servidor le
  indica al modelo que no confirme sin tu permiso. Pero **cumplir esa instrucción depende del modelo**.
  Con modelos locales pequeños o poco probados, deja el modo escritura **desactivado**.
- **Tu token y tu clave** dan acceso a tu Moodle: no los pongas en archivos que subas a un repositorio.
  Prefiere variables de entorno, el mecanismo de `inputs` de VS Code o el modo remoto.
- **Modo restringido (cuestionarios):** solo en local, con su triple llave y su aviso de
  responsabilidad, en cualquier cliente.
- La guía de [REMOTO.md](REMOTO.md) aplica igual a ChatGPT, Open WebUI y Gemini: la URL con la clave
  es una contraseña.

## Probar cualquier cliente

El [MCP Inspector](https://github.com/modelcontextprotocol/inspector) oficial muestra las herramientas
y permite llamarlas sin ningún asistente:

```bash
npx @modelcontextprotocol/inspector npx -y moodle-student-bridge
```

Si algo falla en un cliente, pide la herramienta `estado_conexion`: dice si el token funciona y qué
admite tu Moodle.
