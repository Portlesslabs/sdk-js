/**
 * Contract suite: the real SDK against an in-process fake gateway over real HTTP.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AuthenticationError,
  NotFoundError,
  PermissionError,
  Portless,
  type PortlessError,
  type PortlessOptions,
  ServerError,
  TimeoutError,
  ToolCall,
  ToolExecutionError,
  UpstreamError,
  ValidationError,
  VERSION,
} from "../../src/index";
import { type FakeGateway, startFakeGateway } from "../fixtures/fake-gateway";
import { CONTRACT_ERRORS, REVOKED_KEY, TEST_KEY } from "../fixtures/responses";

let gateway: FakeGateway;

beforeAll(async () => {
  gateway = await startFakeGateway();
});
afterAll(async () => {
  await gateway.close();
});
beforeEach(() => {
  gateway.reset();
});

const client = (options: PortlessOptions = {}) =>
  new Portless({ apiKey: TEST_KEY, baseUrl: gateway.url, ...options });

async function caught(promise: Promise<unknown>): Promise<PortlessError> {
  try {
    await promise;
  } catch (error) {
    return error as PortlessError;
  }
  throw new Error("expected a rejection");
}

const observedCodes = new Set<string>();
function expectError(
  error: PortlessError,
  Ctor: new (...args: never[]) => PortlessError,
  status: number,
  code: string,
) {
  expect(error).toBeInstanceOf(Ctor);
  expect(error.status).toBe(status);
  expect(error.code).toBe(code);
  expect(error.requestId).toMatch(/^req_\d+$/);
  expect(error.message).not.toContain(TEST_KEY);
  observedCodes.add(code);
}

describe("GET /api/v1/me", () => {
  it("returns the workspace and key", async () => {
    const me = await client().me();
    expect(me).toEqual({
      workspace: "acme",
      key: { id: "key_123", name: "CI key" },
      agentId: null,
    });
    const [req] = gateway.requests;
    expect(req?.method).toBe("GET");
    expect(req?.headers.authorization).toBe(`Bearer ${TEST_KEY}`);
    expect(req?.headers["x-portless-client"]).toBe(`portless-sdk-js/${VERSION}`);
    expect(req?.headers["user-agent"]).toBe(`portless-sdk-js/${VERSION}`);
    expect(req?.headers["x-portless-agent"]).toBeUndefined();
  });

  it("resolves the agent by name or id; unknown names are ignored", async () => {
    expect((await client({ agent: "ci-bot" }).me()).agentId).toBe("agt_ci");
    expect((await client({ agent: "agt_cursor" }).me()).agentId).toBe("agt_cursor");
    expect((await client({ agent: "nobody" }).me()).agentId).toBeNull();
  });
});

describe("auth errors", () => {
  it("revoked key -> AuthenticationError invalid_api_key", async () => {
    const error = await caught(new Portless({ apiKey: REVOKED_KEY, baseUrl: gateway.url }).me());
    expectError(error, AuthenticationError, 401, "invalid_api_key");
    expect(error.message).not.toContain(REVOKED_KEY);
  });

  it("unknown key -> invalid_api_key", async () => {
    const error = await caught(
      new Portless({ apiKey: "pl_live_unknown", baseUrl: gateway.url }).me(),
    );
    expectError(error, AuthenticationError, 401, "invalid_api_key");
  });

  it("missing header -> missing_api_key (e.g. a proxy stripped it)", async () => {
    const stripAuth: PortlessOptions["fetch"] = (input, init) => {
      const headers = new Headers(init?.headers);
      headers.delete("authorization");
      return fetch(input, { ...init, headers });
    };
    const error = await caught(client({ fetch: stripAuth }).servers.list());
    expectError(error, AuthenticationError, 401, "missing_api_key");
    // 401 is not retried.
    expect(gateway.requests).toHaveLength(1);
  });
});

describe("servers", () => {
  it("lists servers with the documented shape", async () => {
    const servers = await client().servers.list();
    expect(servers.length).toBeGreaterThan(0);
    for (const server of servers) {
      expect(server).toEqual({
        id: expect.any(String),
        name: expect.any(String),
        namespace: expect.any(String),
        transport: expect.stringMatching(/^(http|sse|stdio)$/),
        endpoint: expect.any(String),
        status: expect.stringMatching(/^(healthy|degraded|offline)$/),
        credentialHeaders: expect.any(Array),
        createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      });
    }
  });

  it("syncs a server", async () => {
    const result = await client().servers.sync("srv_github");
    expect(result).toEqual({
      server: "github",
      added: ["github.list_prs"],
      updated: ["github.get_issue"],
      missing: [],
    });
    expect(gateway.requests[0]).toMatchObject({
      method: "POST",
      path: "/api/v1/servers/srv_github/sync",
    });
    expect(gateway.requests[0]?.body).toBeUndefined();
  });

  it("encodes the server id", async () => {
    const error = await caught(client().servers.sync("../tools"));
    expectError(error, NotFoundError, 404, "server_not_found");
    expect(gateway.requests[0]?.path).toBe("/api/v1/servers/..%2Ftools/sync");
  });

  it("stdio server sync -> UpstreamError transport_not_supported", async () => {
    expectError(
      await caught(client().servers.sync("srv_local")),
      UpstreamError,
      501,
      "transport_not_supported",
    );
  });

  it("unreachable server sync -> UpstreamError upstream_unreachable, not retried", async () => {
    expectError(
      await caught(client().servers.sync("srv_down")),
      UpstreamError,
      502,
      "upstream_unreachable",
    );
    expect(gateway.requests).toHaveLength(1);
  });
});

describe("tools.list", () => {
  it("lists all tools", async () => {
    const tools = await client().tools.list();
    expect(tools.map((t) => t.tool)).toContain("github.create_issue");
    for (const tool of tools) {
      expect(tool).toEqual({
        id: expect.any(String),
        name: expect.any(String),
        description: expect.any(String),
        enabled: expect.any(Boolean),
        tool: `${tool.server.namespace}.${tool.name}`,
        server: {
          id: expect.any(String),
          namespace: expect.any(String),
          name: expect.any(String),
          transport: expect.any(String),
          status: expect.any(String),
        },
      });
    }
  });

  it("enabled: true is filtered by the gateway", async () => {
    const tools = await client().tools.list({ enabled: true });
    expect(tools.every((t) => t.enabled)).toBe(true);
    expect(gateway.requests[0]?.query).toEqual({ enabled: "true" });
  });

  it("enabled: false returns only disabled tools", async () => {
    const tools = await client().tools.list({ enabled: false });
    expect(tools.map((t) => t.tool)).toEqual(["github.create_issue"]);
  });
});

describe("tools.call", () => {
  it("calls a tool and exposes result, text and json()", async () => {
    const call = await client().tools.call("github.get_issue", { owner: "acme", issue_number: 7 });
    expect(call).toBeInstanceOf(ToolCall);
    expect(call.tool).toBe("github.get_issue");
    expect(call.latencyMs).toEqual(expect.any(Number));
    expect(call.isError).toBe(false);
    expect(call.json()).toEqual({ number: 7, title: "Bug", state: "open" });
    expect(JSON.parse(call.text)).toEqual(call.json());
    const [req] = gateway.requests;
    expect(req?.headers["content-type"]).toBe("application/json");
    expect(req?.body).toEqual({
      tool: "github.get_issue",
      arguments: { owner: "acme", issue_number: 7 },
    });
  });

  it("accepts namespace__tool", async () => {
    const call = await client().tools.call("github__get_issue");
    expect(call.tool).toBe("github.get_issue");
  });

  it("handles every content type", async () => {
    const call = await client().tools.call("github.rich");
    expect(call.text).toBe("line 1\nline 2");
    expect(call.result.content.map((c) => c.type)).toEqual([
      "text",
      "image",
      "audio",
      "resource_link",
      "resource",
      "hologram",
      "text",
    ]);
    expect(call.result._meta).toEqual({ trace: "t1" });
  });

  it("call() resolves with isError; run() throws ToolExecutionError", async () => {
    const call = await client().tools.call("github.fail");
    expect(call.isError).toBe(true);
    expect(call.text).toBe("Something went wrong upstream");
    const error = (await caught(client().tools.run("github.fail"))) as ToolExecutionError;
    expect(error).toBeInstanceOf(ToolExecutionError);
    expect(error.toolCall.isError).toBe(true);
    expect(error.message).toBe("Tool github.fail returned an error: Something went wrong upstream");
  });

  it("run() resolves for successful tools", async () => {
    await expect(client().tools.run("github.get_issue")).resolves.toBeInstanceOf(ToolCall);
  });

  it("disabled tool -> PermissionError tool_disabled", async () => {
    expectError(
      await caught(client().tools.call("github.create_issue")),
      PermissionError,
      403,
      "tool_disabled",
    );
  });

  it("unknown tool -> NotFoundError tool_not_found", async () => {
    expectError(
      await caught(client().tools.call("github.nope")),
      NotFoundError,
      404,
      "tool_not_found",
    );
  });

  it("stdio tool -> UpstreamError transport_not_supported, never retried", async () => {
    const error = await caught(client().tools.call("local.read_file", {}, { retry: true }));
    expectError(error, UpstreamError, 501, "transport_not_supported");
    expect(gateway.requests).toHaveLength(1);
  });

  it("upstream down -> UpstreamError upstream_unreachable", async () => {
    expectError(
      await caught(client().tools.call("down.ping")),
      UpstreamError,
      502,
      "upstream_unreachable",
    );
    expect(gateway.requests).toHaveLength(1);
  });

  it("broken upstream -> UpstreamError upstream_error", async () => {
    expectError(
      await caught(client().tools.call("github.broken")),
      UpstreamError,
      502,
      "upstream_error",
    );
  });

  it("HTML 502 from a proxy -> UpstreamError with a sensible message", async () => {
    const error = await caught(client().tools.call("errors.html_502"));
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.status).toBe(502);
    expect(error.code).toBe("http_502");
    expect(error.message).toMatch(/HTTP 502.*non-JSON body/);
  });

  it.each([
    "invalid_json",
    "invalid_request",
    "method_not_allowed",
    "invalid_endpoint",
    "endpoint_not_allowed",
    "credentials_unavailable",
    "internal_error",
  ])("errors.%s maps per contract", async (code) => {
    const [status] = CONTRACT_ERRORS.find(([, c]) => c === code) ?? [0];
    const Expected = status >= 500 ? ServerError : ValidationError;
    expectError(await caught(client().tools.call(`errors.${code}`)), Expected, status, code);
  });
});

describe("agent attribution", () => {
  it("uses the client default agent", async () => {
    await client({ agent: "ci-bot" }).tools.call("github.echo", { x: 1 });
    expect(gateway.calls).toEqual([
      { tool: "github.echo", arguments: { x: 1 }, agentId: "agt_ci" },
    ]);
    expect(gateway.requests[0]?.headers["x-portless-agent"]).toBe("ci-bot");
  });

  it("per-call agent wins", async () => {
    const call = await client({ agent: "ci-bot" }).tools.call(
      "github.echo",
      {},
      { agent: "cursor" },
    );
    expect(call.json()).toEqual({ arguments: {}, agentId: "agt_cursor" });
    expect(gateway.requests[0]?.headers["x-portless-agent"]).toBe("cursor");
    expect(gateway.requests[0]?.body).toMatchObject({ agent: "cursor" });
  });

  it("no agent -> null", async () => {
    const call = await client().tools.call("github.echo");
    expect(call.json()).toEqual({ arguments: null, agentId: null });
  });
});

describe("timeouts and cancellation", () => {
  it("a slow tool hits the SDK timeout -> TimeoutError", async () => {
    const started = Date.now();
    const error = await caught(client({ timeoutMs: 200 }).tools.call("github.slow", { ms: 3_000 }));
    expect(error).toBeInstanceOf(TimeoutError);
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("per-call timeoutMs", async () => {
    const error = await caught(
      client().tools.call("github.slow", { ms: 3_000 }, { timeoutMs: 150 }),
    );
    expect(error).toBeInstanceOf(TimeoutError);
  });

  it("a slow tool within the timeout succeeds", async () => {
    const call = await client({ timeoutMs: 2_000 }).tools.call("github.slow", { ms: 50 });
    expect(call.text).toBe("finally");
  });

  it("user abort -> AbortError", async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);
    const error = await client()
      .tools.call("github.slow", { ms: 3_000 }, { signal: controller.signal })
      .catch((e: unknown) => e);
    expect((error as Error).name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(TimeoutError);
  });
});

describe("retries over HTTP", () => {
  it("tools.call is not retried by default (503 surfaces)", async () => {
    const error = await caught(client().tools.call("flaky.flaky"));
    expect(error).toBeInstanceOf(ServerError);
    expect(error.status).toBe(503);
    expect(gateway.requests).toHaveLength(1);
  });

  it("tools.call with retry: true succeeds after two 503s", async () => {
    const call = await client().tools.call("flaky.flaky", {}, { retry: true });
    expect(call.text).toBe("ok after 3 attempts");
    expect(gateway.requests).toHaveLength(3);
  });

  it("tools.call with retry: true gives up after maxRetries", async () => {
    const error = await caught(
      client({ maxRetries: 1 }).tools.call("flaky.flaky", {}, { retry: true }),
    );
    expect(error.status).toBe(503);
    expect(gateway.requests).toHaveLength(2);
  });

  it.each([502, 503, 504])("GETs are retried on %i", async (status) => {
    gateway.failNext("/api/v1/tools", status, 2);
    const tools = await client().tools.list();
    expect(tools.length).toBeGreaterThan(0);
    expect(gateway.requests).toHaveLength(3);
  });

  it("GETs give up after 1 + maxRetries attempts", async () => {
    gateway.failNext("/api/v1/me", 503, 5);
    const error = await caught(client({ maxRetries: 2 }).me());
    expect(error.status).toBe(503);
    expect(gateway.requests).toHaveLength(3);
  });

  it("GETs are retried after connection failures", async () => {
    let failures = 0;
    const flakyNetwork: PortlessOptions["fetch"] = (input, init) => {
      if (failures++ < 1) return Promise.reject(new TypeError("fetch failed"));
      return fetch(input, init);
    };
    await expect(client({ fetch: flakyNetwork }).servers.list()).resolves.toHaveLength(4);
    expect(gateway.requests).toHaveLength(1);
  });
});

describe("POST /api/v1/mcp (config helper)", () => {
  it("mcp.url and mcp.config() point at a working MCP endpoint", async () => {
    const portless = client({ agent: "cursor" });
    const entry = portless.mcp.config().mcpServers.portless;
    expect(entry?.url).toBe(`${gateway.url}/api/v1/mcp`);
    const headers = {
      ...entry?.headers,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    };
    const rpc = async (method: string, params?: unknown) => {
      const res = await fetch(entry?.url ?? "", {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      return (await res.json()) as { result: Record<string, unknown> };
    };
    expect((await rpc("initialize")).result.serverInfo).toMatchObject({ name: "portless-fake" });
    const list = (await rpc("tools/list")).result.tools as Array<{ name: string }>;
    expect(list.map((t) => t.name)).toContain("github__get_issue");
    const result = (await rpc("tools/call", { name: "github__echo", arguments: { a: 1 } })).result;
    expect(result.content).toEqual([
      { type: "text", text: JSON.stringify({ arguments: { a: 1 }, agentId: "agt_cursor" }) },
    ]);
  });

  it("GET and DELETE -> 405 method_not_allowed", async () => {
    for (const method of ["GET", "DELETE"]) {
      const res = await fetch(client().mcp.url, {
        method,
        headers: { authorization: `Bearer ${TEST_KEY}` },
      });
      expect(res.status).toBe(405);
      expect(await res.json()).toEqual({
        error: { code: "method_not_allowed", message: expect.any(String) },
      });
    }
  });

  it("raw invalid JSON -> 400 invalid_json; responses are no-store", async () => {
    const res = await fetch(`${gateway.url}/api/v1/tools/call`, {
      method: "POST",
      headers: { authorization: `Bearer ${TEST_KEY}`, "content-type": "application/json" },
      body: "{nope",
    });
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_json");
  });
});

describe("coverage of the error contract", () => {
  it("every error code in the contract was exercised end to end", () => {
    const expected = CONTRACT_ERRORS.map(([, code]) => code).sort();
    expect([...observedCodes].sort()).toEqual(expected);
  });
});
