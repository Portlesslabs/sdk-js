/**
 * Runs every example against the in-process fake gateway (`pnpm examples:check`).
 * Examples import "@portlesslabs/sdk", which resolves to the built dist/ through
 * package self-reference.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startFakeGateway } from "../test/fixtures/fake-gateway";
import { TEST_KEY } from "../test/fixtures/responses";

const root = fileURLToPath(new URL("..", import.meta.url));
const tsxCli = fileURLToPath(new URL("../node_modules/tsx/dist/cli.mjs", import.meta.url));

const gateway = await startFakeGateway();
const env = { ...process.env, PORTLESS_API_KEY: TEST_KEY, PORTLESS_BASE_URL: gateway.url };
let failed = false;

function run(file: string, args: string[] = []): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [tsxCli, file, ...args], { cwd: root, env });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code) => resolve({ code, output }));
  });
}

function check(name: string, ok: boolean, detail: string): void {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failed = true;
    console.log(detail.replace(/^/gm, "      "));
  }
}

const expectations: Array<[string, string[], (out: string) => boolean]> = [
  ["examples/basic.ts", [], (o) => o.includes("Workspace: acme") && o.includes('"title":"Bug"')],
  [
    "examples/agent-attribution.ts",
    [],
    (o) => o.includes("agent: agt_ci") && o.includes("call 2 (cursor)"),
  ],
  [
    "examples/error-handling.ts",
    [],
    (o) =>
      o.includes("github.get_issue: ok") &&
      o.includes("switch the tool on in the dashboard (tool_disabled)") &&
      o.includes("no such tool") &&
      o.includes("bad request") &&
      o.includes("cancelled: AbortError"),
  ],
  [
    "examples/mcp-config.ts",
    [],
    (o) =>
      o.includes(`${gateway.url}/api/v1/mcp`) &&
      o.includes("pl_live_****") &&
      !o.includes(TEST_KEY),
  ],
  ["examples/mcp-config.ts", ["--reveal"], (o) => o.includes(`Bearer ${TEST_KEY}`)],
];

for (const [file, args, ok] of expectations) {
  gateway.reset();
  const { code, output } = await run(file, args);
  check(`${file} ${args.join(" ")}`.trim(), code === 0 && ok(output), output);
}

// edge-runtime.ts exports a fetch handler: invoke it in-process.
gateway.reset();
const edge = (await import("../examples/edge-runtime")).default;
const env2 = { PORTLESS_API_KEY: TEST_KEY, PORTLESS_BASE_URL: gateway.url };
const okRes = await edge.fetch(new Request("https://worker.test/issue?number=5"), env2);
const okBody = (await okRes.json()) as { issue?: { number?: number } };
check(
  "examples/edge-runtime.ts (200)",
  okRes.status === 200 && okBody.issue?.number === 5,
  JSON.stringify(okBody),
);
const notFound = await edge.fetch(new Request("https://worker.test/nope"), env2);
check("examples/edge-runtime.ts (404)", notFound.status === 404, String(notFound.status));
const badKey = await edge.fetch(new Request("https://worker.test/issue"), {
  ...env2,
  PORTLESS_API_KEY: "pl_live_wrong",
});
const badBody = await badKey.text();
check(
  "examples/edge-runtime.ts (401, key not leaked)",
  badKey.status === 401 && !badBody.includes("pl_live_wrong"),
  badBody,
);
check(
  "edge example attributed to edge-worker",
  gateway.requests.some((r) => r.headers["x-portless-agent"] === "edge-worker"),
  JSON.stringify(gateway.requests.map((r) => r.headers["x-portless-agent"])),
);

await gateway.close();
if (failed) {
  console.log("\nexamples:check FAILED");
  process.exit(1);
}
console.log("\nexamples:check passed");
