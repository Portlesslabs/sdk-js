/**
 * Print an MCP client config (Claude Code, Cursor, ...) that points at the Portless gateway.
 *
 *   npx tsx examples/mcp-config.ts            # key redacted (safe to paste in a chat or issue)
 *   npx tsx examples/mcp-config.ts --reveal   # real key: paste into a LOCAL config file only
 *
 * WARNING: the real config contains your secret API key. Never commit it.
 */
import { Portless } from "@portlesslabs/sdk";

const portless = new Portless();
const config = portless.mcp.config({
  name: "portless",
  agent: process.env.PORTLESS_AGENT ?? "cursor",
});

const reveal = process.argv.includes("--reveal");
const printable = reveal
  ? config
  : JSON.parse(JSON.stringify(config).replace(/Bearer pl_live_[^"]+/g, "Bearer pl_live_****"));

console.log(`MCP endpoint: ${portless.mcp.url}\n`);
console.log("Cursor (~/.cursor/mcp.json) and other `mcpServers` clients:");
console.log(JSON.stringify(printable, null, 2));

// VS Code uses a "servers" key and an explicit transport type.
const entry = printable.mcpServers.portless;
console.log("\nVS Code (.vscode/mcp.json):");
console.log(JSON.stringify({ servers: { portless: { type: "http", ...entry } } }, null, 2));

if (!reveal) console.log("\n(Key redacted. Re-run with --reveal to print the real key.)");
