/**
 * Basic usage: who am I, which tools can I call, call one.
 *
 *   PORTLESS_API_KEY=pl_live_... npx tsx examples/basic.ts
 *
 * Set PORTLESS_TOOL to call a different tool (default: github.get_issue).
 */
import { Portless } from "@portlesslabs/sdk";

const portless = new Portless(); // reads PORTLESS_API_KEY (and PORTLESS_BASE_URL)

const me = await portless.me();
console.log(`Workspace: ${me.workspace} (key "${me.key.name}")`);

const tools = await portless.tools.list({ enabled: true });
console.log(`${tools.length} enabled tools:`);
for (const tool of tools) {
  console.log(`  ${tool.tool.padEnd(28)} ${tool.server.status.padEnd(9)} ${tool.description}`);
}

const toolName = process.env.PORTLESS_TOOL ?? "github.get_issue";
const call = await portless.tools.call(toolName, { owner: "acme", repo: "app", issue_number: 1 });

if (call.isError) {
  console.error(`${call.tool} failed after ${call.latencyMs}ms: ${call.text}`);
  process.exitCode = 1;
} else {
  console.log(`${call.tool} answered in ${call.latencyMs}ms:`);
  console.log(call.text);
}
