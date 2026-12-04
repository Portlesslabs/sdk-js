import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AuthenticationError,
  DEFAULT_BASE_URL,
  Portless,
  type PortlessOptions,
  ValidationError,
  VERSION,
} from "../../src/index";
import { json, mockFetch } from "../fixtures/mock-fetch";
import { me, servers, syncResult, TEST_KEY, tools } from "../fixtures/responses";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const fakeFetch = mockFetch(json(me)).fetch;

function expectThrow(fn: () => unknown, Ctor: typeof ValidationError, code: string) {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(Ctor);
  expect((caught as ValidationError).code).toBe(code);
  return caught as ValidationError;
}

describe("API key", () => {
  it("throws missing_api_key when no key is given or in env", () => {
    vi.stubEnv("PORTLESS_API_KEY", "");
    const error = expectThrow(() => new Portless(), AuthenticationError, "missing_api_key");
    expect(error.message).toContain("PORTLESS_API_KEY");
  });

  it.each(["sk_live_abc", "pl_test_abc", "pl_live_", "pl_live_ab c", "PL_LIVE_abc"])(
    "throws invalid_api_key for %j",
    (apiKey) => {
      expectThrow(() => new Portless({ apiKey }), AuthenticationError, "invalid_api_key");
    },
  );

  it("throws invalid_api_key for a non-string key", () => {
    expectThrow(
      () => new Portless({ apiKey: 123 as unknown as string }),
      AuthenticationError,
      "invalid_api_key",
    );
  });

  it("falls back to PORTLESS_API_KEY", async () => {
    vi.stubEnv("PORTLESS_API_KEY", ` ${TEST_KEY}\n`);
    const { fetch, requests } = mockFetch(json(me));
    await new Portless({ fetch }).me();
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${TEST_KEY}`);
  });

  it("an explicit key wins over env", async () => {
    vi.stubEnv("PORTLESS_API_KEY", "pl_live_from_env");
    const { fetch, requests } = mockFetch(json(me));
    await new Portless({ apiKey: TEST_KEY, fetch }).me();
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${TEST_KEY}`);
  });

  it("works when process is undefined (browsers, Workers)", () => {
    vi.stubGlobal("process", undefined);
    expectThrow(() => new Portless(), AuthenticationError, "missing_api_key");
    const portless = new Portless({ apiKey: TEST_KEY, fetch: fakeFetch });
    expect(portless.baseUrl).toBe(DEFAULT_BASE_URL);
  });
});

describe("baseUrl", () => {
  it("defaults to production", () => {
    vi.stubEnv("PORTLESS_BASE_URL", "");
    expect(new Portless({ apiKey: TEST_KEY }).baseUrl).toBe("https://www.initpbj.dev");
  });

  it("reads PORTLESS_BASE_URL", () => {
    vi.stubEnv("PORTLESS_BASE_URL", "http://localhost:3000/");
    expect(new Portless({ apiKey: TEST_KEY }).baseUrl).toBe("http://localhost:3000");
  });

  it.each([
    ["https://gw.test", "https://gw.test"],
    ["https://gw.test/", "https://gw.test"],
    ["https://gw.test///", "https://gw.test"],
    ["https://gw.test/prefix/", "https://gw.test/prefix"],
    ["  https://gw.test/  ", "https://gw.test"],
  ])("normalises %j", async (baseUrl, expected) => {
    const { fetch, requests } = mockFetch(json(me));
    const portless = new Portless({ apiKey: TEST_KEY, baseUrl, fetch });
    expect(portless.baseUrl).toBe(expected);
    await portless.me();
    expect(requests[0]?.url).toBe(`${expected}/api/v1/me`);
  });

  it.each(["not a url", "ftp://gw.test", "https://gw.test/?x=1", "https://gw.test/#a"])(
    "rejects %j",
    (baseUrl) => {
      expectThrow(
        () => new Portless({ apiKey: TEST_KEY, baseUrl }),
        ValidationError,
        "invalid_base_url",
      );
    },
  );

  it("rejects a non-string baseUrl", () => {
    expectThrow(
      () => new Portless({ apiKey: TEST_KEY, baseUrl: 1 as unknown as string }),
      ValidationError,
      "invalid_base_url",
    );
  });
});

describe("other options", () => {
  const base: PortlessOptions = { apiKey: TEST_KEY, fetch: fakeFetch };

  it("has sensible defaults", () => {
    const portless = new Portless(base);
    expect(portless.timeoutMs).toBe(60_000);
    expect(portless.maxRetries).toBe(2);
    expect(portless.agent).toBeUndefined();
  });

  it.each<[string, PortlessOptions]>([
    ["timeoutMs 0", { timeoutMs: 0 }],
    ["timeoutMs NaN", { timeoutMs: Number.NaN }],
    ["timeoutMs Infinity", { timeoutMs: Number.POSITIVE_INFINITY }],
    ["maxRetries -1", { maxRetries: -1 }],
    ["maxRetries 1.5", { maxRetries: 1.5 }],
    ["agent empty", { agent: " " }],
    ["agent newline", { agent: "bot\r\nX-Evil: 1" }],
    ["fetch not a function", { fetch: "nope" as unknown as PortlessOptions["fetch"] }],
    ["headers array", { headers: [] as unknown as Record<string, string> }],
    ["header value not string", { headers: { a: 1 } as unknown as Record<string, string> }],
    ["header value newline", { headers: { a: "b\nc" } }],
    ["header name invalid", { headers: { "bad header": "x" } }],
  ])("rejects %s", (_label, options) => {
    expectThrow(() => new Portless({ ...base, ...options }), ValidationError, "invalid_option");
  });

  it("rejects non-object options", () => {
    expectThrow(
      () => new Portless(null as unknown as PortlessOptions),
      ValidationError,
      "invalid_option",
    );
  });

  it("errors clearly when there is no global fetch", () => {
    vi.stubGlobal("fetch", undefined);
    expectThrow(() => new Portless({ apiKey: TEST_KEY }), ValidationError, "fetch_unavailable");
  });
});

describe("redaction of the client itself", () => {
  const portless = new Portless({
    apiKey: TEST_KEY,
    agent: "bot",
    fetch: fakeFetch,
    baseUrl: "https://gw.test",
  });

  it("toJSON / JSON.stringify", () => {
    expect(portless.toJSON()).toEqual({
      baseUrl: "https://gw.test",
      apiKey: "pl_live_****",
      agent: "bot",
      timeoutMs: 60_000,
      maxRetries: 2,
    });
    expect(JSON.stringify(portless)).not.toContain(TEST_KEY);
    expect(new Portless({ apiKey: TEST_KEY, fetch: fakeFetch }).toJSON()).not.toHaveProperty(
      "agent",
    );
  });

  it("toString, util.inspect and Deno.customInspect", () => {
    const outputs = [
      String(portless),
      `${portless}`,
      inspect(portless),
      inspect(portless, { depth: 10, showHidden: true }),
      inspect({ nested: portless }, { depth: 10 }),
      inspect(portless.tools, { depth: 10, showHidden: true }),
      inspect(portless.servers, { depth: 10, showHidden: true }),
      inspect(portless.mcp, { depth: 10, showHidden: true }),
      JSON.stringify(portless.tools),
      JSON.stringify(portless.mcp),
      (portless as unknown as Record<symbol, () => string>)[Symbol.for("Deno.customInspect")]?.() ??
        "",
    ];
    for (const output of outputs) expect(output).not.toContain(TEST_KEY);
    expect(String(portless)).toContain("pl_live_****");
    expect(inspect(portless)).toContain("pl_live_****");
    expect(Object.values(portless).join(" ")).not.toContain(TEST_KEY);
  });
});

describe("resources", () => {
  it("servers.list / sync / tools.list hit the right endpoints", async () => {
    const { fetch, requests } = mockFetch(
      json({ servers }),
      json(syncResult),
      json({ tools }),
      json({ tools }),
      json({ tools }),
    );
    const portless = new Portless({ apiKey: TEST_KEY, baseUrl: "https://gw.test", fetch });
    await expect(portless.servers.list()).resolves.toEqual(servers);
    await expect(portless.servers.sync("srv/with space")).resolves.toEqual(syncResult);
    await expect(portless.tools.list()).resolves.toEqual(tools);
    await expect(portless.tools.list({ enabled: true })).resolves.toEqual(tools);
    const disabled = await portless.tools.list({ enabled: false });
    expect(disabled.map((t) => t.tool)).toEqual(["github.create_issue"]);
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET https://gw.test/api/v1/servers",
      "POST https://gw.test/api/v1/servers/srv%2Fwith%20space/sync",
      "GET https://gw.test/api/v1/tools",
      "GET https://gw.test/api/v1/tools?enabled=true",
      "GET https://gw.test/api/v1/tools",
    ]);
    expect(requests[1]?.body).toBeUndefined();
    expect(requests[1]?.headers.get("content-type")).toBeNull();
  });

  it("validates inputs locally before sending", async () => {
    const { fetch } = mockFetch(json({}));
    const portless = new Portless({ apiKey: TEST_KEY, fetch });
    const cases: Array<[() => Promise<unknown>, string]> = [
      [() => portless.servers.sync(""), "invalid_server_id"],
      [() => portless.servers.sync(42 as unknown as string), "invalid_server_id"],
      [() => portless.tools.call("nonamespace"), "invalid_tool_name"],
      [
        () => portless.tools.call("a.b", [] as unknown as Record<string, unknown>),
        "invalid_arguments",
      ],
      [
        () => portless.tools.call("a.b", null as unknown as Record<string, unknown>),
        "invalid_arguments",
      ],
      [
        () => portless.tools.call("a.b", "x" as unknown as Record<string, unknown>),
        "invalid_arguments",
      ],
      [() => portless.tools.call("a.b", {}, { agent: "" }), "invalid_option"],
      [() => portless.tools.call("a.b", {}, { timeoutMs: -1 }), "invalid_option"],
      [() => portless.tools.call("a.b", {}, null as unknown as object), "invalid_option"],
      [() => portless.tools.list({ enabled: "yes" as unknown as boolean }), "invalid_option"],
      [() => portless.me({ timeoutMs: 0 }), "invalid_option"],
      [() => portless.me(5 as unknown as object), "invalid_option"],
    ];
    for (const [fn, code] of cases) {
      await expect(fn()).rejects.toMatchObject({ name: "ValidationError", code });
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("packaging invariants", () => {
  const srcDir = join(__dirname, "../../src");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : [path];
    });

  it("src has no node: imports, no console and no process access outside env.ts", () => {
    for (const file of files(srcDir)) {
      // Strip comments: TSDoc examples may mention console.log.
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/from\s+["']node:/);
      expect(code, file).not.toMatch(/require\(["']node:/);
      expect(code, file).not.toMatch(/\bconsole\./);
      if (!file.endsWith("env.ts")) expect(code, file).not.toMatch(/\bprocess\./);
    }
  });

  it("has zero runtime dependencies and VERSION matches package.json", () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, "../../package.json"), "utf8"));
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(pkg.peerDependencies ?? {}).toEqual({});
    expect(VERSION).toBe(pkg.version);
    expect(pkg.sideEffects).toBe(false);
  });
});
