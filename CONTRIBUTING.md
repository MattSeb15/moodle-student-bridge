# Contributing / Cómo colaborar

Thanks for helping! Issues and PRs are welcome in **English or Spanish**.
¡Gracias por colaborar! Puedes escribir issues y PRs en **español o inglés**.

## ⚠ Never share your token / Nunca compartas tu token

Do **not** paste your Moodle token, `.env`, `moodlemobile://token=...` links, or screenshots that show
them in issues, PRs or commits. If you did, reset it (see [SECURITY.md](SECURITY.md)).
CI blocks commits that contain a `.env` or something that looks like a token.

No pegues tu token, tu `.env`, enlaces `moodlemobile://token=...` ni capturas donde se vean. Si lo
hiciste, regenéralo (ver [SECURITY.md](SECURITY.md)).

Also avoid sharing other people's data (classmates' names, grades, emails) in examples or logs.
Evita también datos de otras personas (nombres, notas o correos de compañeros) en ejemplos o registros.

## Setup

```bash
git clone https://github.com/MattSeb15/moodle-student-bridge.git
cd moodle-student-bridge
npm install
npm test                 # runs without network, against a mocked Moodle
npm run token            # optional: create .env with your own token
npm run probar           # optional: smoke test against your Moodle
```

Node.js 20.12+ is required. No build step: plain ES modules in `src/`.

## Project layout

| Path | What |
|---|---|
| `src/index.js` | MCP server and read-only tools |
| `src/moodle.js` | Moodle REST client, HTML/PDF/Office text extraction, formatting helpers |
| `src/escritura.js` | Write mode: assignment analysis, checks, two-step confirmation, actions |
| `src/resumen.js` | Weekly summary shared by the tool and the reminders |
| `src/recordar.js` | ntfy phone reminders |
| `src/obtener-token.js` | Token assistant |
| `test/` | `node:test` suites (mocked `fetch`, no real Moodle) |

## Guidelines

- **Read-only by default.** Anything that changes Moodle goes in `src/escritura.js`, only registers
  with `MOODLE_ESCRITURA=1`, and must follow the two-step pattern: a `preparar_*` tool that only reads
  and checks, then `confirmar`, which re-validates before executing.
- **Respect Moodle's rules.** Never try to work around capabilities, cut-off dates or file
  restrictions; explain them to the user instead.
- **Tests:** add or update tests in `test/` for every change. Write actions must be tested against the
  mocked Moodle, never against a real account in CI.
- **Testing against your own Moodle:** use read-only tools freely. For write actions, test only on
  things you own and can undo (for example, messages to yourself with `preparar_mensaje` → `"yo"`).
- **User-facing text** (tool output) is in Spanish for now; keep it clear and short.
- Keep dependencies minimal.

## Pull requests

1. Fork and create a branch.
2. `npm test` must pass.
3. Describe what changed and how you tested it, and say which Moodle version you tried it on, if any.
4. If you add a tool, update the tables in `README.md`/`README.es.md`, the `tools` list in `manifest.json` and its title and hints in `src/anotaciones.js`.

## Releases (maintainers)

1. Update `version` in `package.json`, `manifest.json`, `src/index.js`, `plugin/.claude-plugin/plugin.json` and `plugin-remoto/.claude-plugin/plugin.json`, and the pinned version in `plugin/.mcp.json` (`moodle-student-bridge@X.Y.Z`), and add an entry to `CHANGELOG.md`.
2. `git tag vX.Y.Z && git push --tags`: the Release workflow runs the tests, builds the `.mcpb` from a
   clean checkout, publishes the package to npm with
   [Trusted Publishing](https://docs.npmjs.com/trusted-publishers) (no token; provenance is added
   automatically) and attaches the `.mcpb` to a GitHub Release. npm is published first, so a failed
   publish never leaves a GitHub Release without its npm version. Re-running the job skips npm if
   that version is already there.

### npm Trusted Publisher (one-time setup)

On npmjs.com → package `moodle-student-bridge` → Settings → **Trusted Publisher** → GitHub Actions:

- Organization or user: `MattSeb15`
- Repository: `moodle-student-bridge`
- Workflow filename: `release.yml`
- Environment: leave empty
- Allowed actions: make sure `npm publish` is allowed.

npm doesn't validate this when you save it, and a new configuration expires if it isn't used for a
successful publish within 2 days, so set it up right before pushing the next tag. Once a release
has published this way, you can turn on "Require two-factor authentication and disallow tokens"
under Publishing access and revoke any old automation tokens.

If the npm step fails (configuration missing or expired), the GitHub Release isn't created: fix the
Trusted Publisher and re-run the job.
