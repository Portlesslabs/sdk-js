/**
 * Error handling: every error class the SDK throws, and what to do about each.
 */
import {
  AuthenticationError,
  ConnectionError,
  NotFoundError,
  PermissionError,
  Portless,
  PortlessError,
  ServerError,
  TimeoutError,
  ToolExecutionError,
  UpstreamError,
  ValidationError,
} from "@portlesslabs/sdk";

const portless = new Portless({ timeoutMs: 30_000 });

async function attempt(tool: string, args: Record<string, unknown> = {}): Promise<void> {
  try {
    // run() throws ToolExecutionError when the tool ran but reported isError: true.
    const call = await portless.tools.run(tool, args);
    console.log(`${tool}: ok (${call.latencyMs}ms)`);
  } catch (error) {
    if (error instanceof ToolExecutionError) {
      console.log(`${tool}: the tool ran but failed: ${error.toolCall.text}`);
    } else if (error instanceof AuthenticationError) {
      console.log(`${tool}: check PORTLESS_API_KEY (${error.code})`);
    } else if (error instanceof PermissionError) {
      console.log(`${tool}: switch the tool on in the dashboard (${error.code})`);
    } else if (error instanceof NotFoundError) {
      console.log(`${tool}: no such tool; try portless.tools.list() (${error.code})`);
    } else if (error instanceof ValidationError) {
      console.log(`${tool}: bad request: ${error.message}`);
    } else if (error instanceof UpstreamError) {
      // transport_not_supported (stdio server) vs upstream_error / upstream_unreachable
      console.log(`${tool}: upstream MCP server problem (${error.code}, HTTP ${error.status})`);
    } else if (error instanceof TimeoutError) {
      console.log(`${tool}: timed out`);
    } else if (error instanceof ConnectionError) {
      console.log(`${tool}: network problem: ${error.message}`);
    } else if (error instanceof ServerError) {
      console.log(`${tool}: gateway error (${error.code}); request id ${error.requestId ?? "n/a"}`);
    } else if (error instanceof PortlessError) {
      console.log(`${tool}: ${error.name} ${error.code}: ${error.message}`);
    } else {
      throw error; // not from the SDK (e.g. an AbortError from your own signal)
    }
  }
}

await attempt(process.env.PORTLESS_TOOL ?? "github.get_issue", {
  owner: "acme",
  repo: "app",
  issue_number: 1,
});
await attempt(process.env.PORTLESS_DISABLED_TOOL ?? "github.create_issue");
await attempt("github.this_tool_does_not_exist");
await attempt("not-a-qualified-name");

// Cancelling a call yourself rejects with the platform AbortError, not a PortlessError.
const controller = new AbortController();
controller.abort();
try {
  await portless.tools.call("github.get_issue", {}, { signal: controller.signal });
} catch (error) {
  console.log(`cancelled: ${(error as Error).name}`);
}
