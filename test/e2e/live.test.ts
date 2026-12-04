/**
 * Live smoke test against a real Portless gateway. Skipped unless PORTLESS_E2E_API_KEY is set.
 *
 *   PORTLESS_E2E_API_KEY=pl_live_...           (required)
 *   PORTLESS_E2E_BASE_URL=https://...          (optional, defaults to production)
 *   PORTLESS_E2E_TOOL=namespace.tool           (optional; must be read-only / side-effect free)
 *   PORTLESS_E2E_TOOL_ARGS='{"key":"value"}'   (optional JSON arguments)
 *
 * Never logs the key. Never calls a tool unless one is named explicitly.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Portless, ToolCall } from "../../src/index";

const apiKey = process.env.PORTLESS_E2E_API_KEY;
const baseUrl = process.env.PORTLESS_E2E_BASE_URL;
const tool = process.env.PORTLESS_E2E_TOOL;

describe.skipIf(!apiKey)("live gateway (e2e)", () => {
  // Built in beforeAll: the describe body also runs (during collection) when the suite is skipped.
  let portless: Portless;
  beforeAll(() => {
    portless = new Portless({
      ...(apiKey ? { apiKey } : {}),
      ...(baseUrl ? { baseUrl } : {}),
      agent: "portless-sdk-e2e",
      timeoutMs: 30_000,
    });
  });

  it("me()", async () => {
    const me = await portless.me();
    expect(me.workspace).toEqual(expect.any(String));
    expect(me.key.id).toEqual(expect.any(String));
    expect(JSON.stringify(me)).not.toContain(apiKey);
  });

  it("servers.list()", async () => {
    const servers = await portless.servers.list();
    expect(Array.isArray(servers)).toBe(true);
  });

  it("tools.list()", async () => {
    const all = await portless.tools.list();
    const enabled = await portless.tools.list({ enabled: true });
    expect(enabled.length).toBeLessThanOrEqual(all.length);
    expect(enabled.every((t) => t.enabled)).toBe(true);
  });

  it.skipIf(!tool)("tools.call() on PORTLESS_E2E_TOOL", async () => {
    const args = process.env.PORTLESS_E2E_TOOL_ARGS
      ? JSON.parse(process.env.PORTLESS_E2E_TOOL_ARGS)
      : {};
    const call = await portless.tools.call(tool as string, args);
    expect(call).toBeInstanceOf(ToolCall);
    expect(call.latencyMs).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(call.result.content)).toBe(true);
  });
});
