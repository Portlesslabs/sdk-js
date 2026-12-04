import { describe, expect, it } from "vitest";
import { errorClassFor, fromResponse, parseErrorBody } from "../../src/errors";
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
} from "../../src/index";
import { json, mockFetch } from "../fixtures/mock-fetch";
import { CONTRACT_ERRORS, errorBody, failedCall, TEST_KEY } from "../fixtures/responses";

const EXPECTED_CLASS: Record<string, typeof PortlessError> = {
  invalid_json: ValidationError,
  invalid_request: ValidationError,
  missing_api_key: AuthenticationError,
  invalid_api_key: AuthenticationError,
  tool_disabled: PermissionError,
  tool_not_found: NotFoundError,
  server_not_found: NotFoundError,
  method_not_allowed: ValidationError,
  invalid_endpoint: ValidationError,
  endpoint_not_allowed: ValidationError,
  credentials_unavailable: ServerError,
  internal_error: ServerError,
  transport_not_supported: UpstreamError,
  upstream_error: UpstreamError,
  upstream_unreachable: UpstreamError,
};

function client(fetch: ReturnType<typeof mockFetch>["fetch"]) {
  return new Portless({ apiKey: TEST_KEY, baseUrl: "https://gw.test", fetch, maxRetries: 0 });
}

describe("error mapping", () => {
  it.each(CONTRACT_ERRORS)("HTTP %i %s maps to the right class", async (status, code) => {
    const { fetch } = mockFetch(
      json(errorBody(code, `boom ${code}`), status, { "x-request-id": "req_1" }),
    );
    const error = await client(fetch)
      .tools.call("github.get_issue")
      .catch((e: unknown) => e);
    const Expected = EXPECTED_CLASS[code] as typeof PortlessError;
    expect(error).toBeInstanceOf(Expected);
    expect(error).toBeInstanceOf(PortlessError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      status,
      code,
      message: `boom ${code}`,
      requestId: "req_1",
      name: Expected.name,
    });
  });

  it.each([
    [400, ValidationError],
    [401, AuthenticationError],
    [403, PermissionError],
    [404, NotFoundError],
    [405, ValidationError],
    [422, ValidationError],
    [409, PortlessError],
    [429, PortlessError],
    [500, ServerError],
    [501, UpstreamError],
    [502, UpstreamError],
    [503, ServerError],
    [504, ServerError],
  ])("unknown code falls back by status %i", (status, Expected) => {
    const error = errorClassFor(status, "some_future_code");
    expect(error).toBe(Expected);
  });

  it("code wins over status", () => {
    expect(errorClassFor(500, "tool_disabled")).toBe(PermissionError);
  });

  it("ignores inherited object keys as codes", () => {
    expect(errorClassFor(500, "toString")).toBe(ServerError);
    expect(errorClassFor(404, "constructor")).toBe(NotFoundError);
  });

  it("handles an HTML 502 from a proxy", async () => {
    const { fetch } = mockFetch(
      new Response("<html><body><h1>502 Bad Gateway</h1></body></html>", {
        status: 502,
        statusText: "Bad Gateway",
        headers: { "content-type": "text/html" },
      }),
    );
    const error = (await client(fetch)
      .me()
      .catch((e: unknown) => e)) as UpstreamError;
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.status).toBe(502);
    expect(error.code).toBe("http_502");
    expect(error.message).toBe(
      "Portless gateway returned HTTP 502 Bad Gateway with a non-JSON body (likely from a proxy or load balancer).",
    );
  });

  it("handles an HTML 503 as ServerError", async () => {
    const { fetch } = mockFetch(new Response("<html>down</html>", { status: 503 }));
    const error = await client(fetch)
      .me()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerError);
    expect(error).toMatchObject({ status: 503, code: "http_503" });
  });

  it("includes short plain-text bodies and handles empty bodies", () => {
    const base = { headers: new Headers(), redact: (t: string) => t };
    expect(
      fromResponse({ ...base, status: 500, statusText: "", body: "upstream timeout" }).message,
    ).toBe("Portless gateway returned HTTP 500: upstream timeout");
    expect(fromResponse({ ...base, status: 500, statusText: "", body: "" }).message).toBe(
      "Portless gateway returned HTTP 500 with an empty body.",
    );
  });

  it("uses x-vercel-id as request id fallback", () => {
    const error = fromResponse({
      status: 500,
      statusText: "",
      body: "{}",
      headers: new Headers({ "x-vercel-id": "iad1::abc" }),
      redact: (t) => t,
    });
    expect(error.requestId).toBe("iad1::abc");
  });

  it.each([
    ['{"error":{"code":"x","message":"y"}}', { code: "x", message: "y" }],
    ['{"error":{"code":"","message":""}}', {}],
    ['{"error":{"code":5}}', {}],
    ['{"error":"plain"}', { message: "plain" }],
    ['{"message":"top"}', { message: "top" }],
    ["[1,2]", {}],
    ["null", {}],
    ["not json", {}],
    ['{"other":1}', {}],
  ])("parseErrorBody(%s)", (body, expected) => {
    expect(parseErrorBody(body)).toEqual(expected);
  });

  it("toJSON omits undefined fields and the stack", () => {
    const local = new ValidationError("bad", { code: "invalid_option" });
    expect(local.toJSON()).toEqual({
      name: "ValidationError",
      message: "bad",
      code: "invalid_option",
    });
    const remote = new ServerError("x", { code: "c", status: 500, requestId: "r" });
    expect(JSON.parse(JSON.stringify(remote))).toEqual({
      name: "ServerError",
      message: "x",
      code: "c",
      status: 500,
      requestId: "r",
    });
  });

  it("keeps cause", () => {
    const cause = new Error("root");
    expect(new ConnectionError("x", { code: "c", cause }).cause).toBe(cause);
    expect("cause" in new ConnectionError("x", { code: "c" })).toBe(false);
  });

  it("every class has the right name and hierarchy", () => {
    for (const Ctor of [
      AuthenticationError,
      PermissionError,
      NotFoundError,
      ValidationError,
      UpstreamError,
      ServerError,
      ConnectionError,
      TimeoutError,
    ]) {
      const error = new Ctor("m", { code: "c" });
      expect(error.name).toBe(Ctor.name);
      expect(error).toBeInstanceOf(PortlessError);
      expect(String(error)).toBe(`${Ctor.name}: m`);
    }
  });
});

describe("the API key never leaks", () => {
  const leakyMessage = `bad key ${TEST_KEY} rejected`;

  async function collectErrors(): Promise<unknown[]> {
    const errors: unknown[] = [];
    const capture = async (fn: () => unknown) => {
      try {
        await fn();
      } catch (error) {
        errors.push(error);
      }
    };
    // Gateway echoes the key back in every error code.
    for (const [status, code] of CONTRACT_ERRORS) {
      const { fetch } = mockFetch(json(errorBody(code, leakyMessage), status));
      await capture(() => client(fetch).tools.call("github.get_issue"));
    }
    // Plain-text body echoing the key.
    await capture(() => client(mockFetch(new Response(leakyMessage, { status: 500 })).fetch).me());
    // Network error whose message contains the key.
    await capture(() => client(mockFetch(new TypeError(leakyMessage)).fetch).me());
    // Timeout.
    await capture(() =>
      new Portless({
        apiKey: TEST_KEY,
        timeoutMs: 1,
        maxRetries: 0,
        fetch: (_u, init) =>
          new Promise((_r, reject) =>
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
          ),
      }).me(),
    );
    // Tool error text echoing the key.
    const echoed = {
      ...failedCall,
      result: { content: [{ type: "text", text: leakyMessage }], isError: true },
    };
    await capture(() => client(mockFetch(json(echoed)).fetch).tools.run("github.get_issue"));
    // Local validation failures.
    await capture(() => new Portless({ apiKey: `xx${TEST_KEY}` }));
    await capture(() => new Portless({ apiKey: `${TEST_KEY} extra` }));
    await capture(() => new Portless({ apiKey: `pl_live_\n${TEST_KEY}` }));
    await capture(() => client(mockFetch(json({})).fetch).tools.call(TEST_KEY));
    await capture(() => client(mockFetch(json({})).fetch).servers.sync(""));
    return errors;
  }

  it("is absent from message, toString, JSON and snapshots of every error", async () => {
    const errors = await collectErrors();
    expect(errors.length).toBeGreaterThanOrEqual(CONTRACT_ERRORS.length + 8);
    const rendered = errors.map((error) => {
      const e = error as PortlessError;
      return {
        name: e.name,
        code: e.code,
        status: e.status,
        message: e.message,
        string: String(e),
        json: JSON.stringify(e),
      };
    });
    const serialized = JSON.stringify(rendered);
    expect(serialized).not.toContain(TEST_KEY);
    expect(serialized).not.toContain("9f8e7d6c5b4a3210");
    expect(rendered).toMatchSnapshot();
  });

  it("ToolExecutionError carries the call", async () => {
    const { fetch } = mockFetch(json(failedCall));
    const error = (await client(fetch)
      .tools.run("github.get_issue")
      .catch((e: unknown) => e)) as ToolExecutionError;
    expect(error).toBeInstanceOf(ToolExecutionError);
    expect(error.toolCall.isError).toBe(true);
    expect(error.toolCall.text).toBe("Issue not found");
  });
});
