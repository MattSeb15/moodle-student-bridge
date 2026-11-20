// Comprueba la sintaxis de todos los archivos de src/ (los tests no cargan index.js porque arranca el servidor).
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const archivos = readdirSync("src").filter((f) => f.endsWith(".js"));
for (const f of archivos) execFileSync(process.execPath, ["--check", `src/${f}`], { stdio: "inherit" });
console.log(`sintaxis ok: ${archivos.length} archivos`);
