#!/usr/bin/env node
// Prueba de extremo a extremo: arranca el servidor MCP como lo haría un cliente MCP (Claude, Gemini, ChatGPT…) y llama herramientas.
// Uso: npm run probar                       → quien_soy + proximos_vencimientos
//      npm run probar -- ver_tarea '{"tarea":"proyecto"}'

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";

const servidor = fileURLToPath(new URL("./index.js", import.meta.url));
const cliente = new Client({ name: "probar", version: "0.0.0" });
await cliente.connect(new StdioClientTransport({ command: process.execPath, args: [servidor], env: { ...process.env } }));

const { tools } = await cliente.listTools();
console.log(`Herramientas: ${tools.map((t) => t.name).join(", ")}\n`);

const [nombre, args] = process.argv.slice(2);
const llamadas = nombre ? [[nombre, JSON.parse(args ?? "{}")]] : [["quien_soy", {}], ["proximos_vencimientos", { dias: 7 }]];

for (const [n, a] of llamadas) {
  const r = await cliente.callTool({ name: n, arguments: a });
  console.log(`===== ${n} ${JSON.stringify(a)}${r.isError ? " (ERROR)" : ""}`);
  for (const c of r.content) console.log(c.type === "text" ? c.text : `[${c.type} ${c.mimeType}]`);
  console.log();
}
await cliente.close();
