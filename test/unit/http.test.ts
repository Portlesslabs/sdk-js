import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ConnectionError,
  Portless,
  type PortlessOptions,
  ServerError,
  TimeoutError,
  VERSION,
} from "../../src/index";
import { hangingFetch, json, mockFetch, type Responder } from "../fixtures/mock-fetch";
import { me, TEST_KEY, toolCall } from "../fixtures/responses";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(responders: Responder[], options: PortlessOptions = {}) {
  const mock = mockFetch(...responders);
  const portless = new Portless({
    apiKey: TEST_KEY,
    baseUrl: "https://gw.test",
    fetch: mock.fetch,
    ...options,
  });
  return { ...mock, portless };
}

describe("request headers", () => {
  it("sends auth, accept and client version headers on GET", async () => {
    const { portless, requests } = setup([json(me)]);
    await portless.me();
    const [req] = requests;
    expect(req?.url).toBe("https://gw.test/api/v1/me");
    expect(req?.method).toBe("GET");
    expect(req?.headers.get("authorization")).toBe(`Bearer ${TEST_KEY}`);
    expect(req?.headers.get("accept")).toBe("application/json");
    expect(req?.headers.get("x-portless-client")).toBe(`portless-sdk-js/${VERSION}`);
    expect(req?.headers.get("user-agent")).toBe(`portless-sdk-js/${VERSION}`);
    expect(req?.headers.get("content-type")).toBeNull();
    expect(req?.headers.get("x-portless-agent")).toBeNull();
    expect(req?.body).toBeUndefined();
  });

  it("does not set User-Agent in browsers", async () => {
    vi.stubGlobal("document", {});
    const { portless, requests } = setup([json(me)]);
    await portless.me();
    expect(requests[0]?.headers.get("user-agent")).toBeNull();
    expect(requests[0]?.headers.get("x-portless-client")).toBe(`portless-sdk-js/${VERSION}`);
  });

  it("sends Content-Type and JSON body on POST tools/call", async () => {
    const { portless, requests } = setup([json(toolCall)]);
    await portless.tools.call("github__get_issue", { owner: "acme", n: 1 });
    const [req] = requests;
    expect(req?.method).toBe("POST");
    expect(req?.url).toBe("https://gw.test/api/v1/tools/call");
    expect(req?.headers.get("content-type")).toBe("application/json");
    expect(req?.body).toEqual({ tool: "github.get_issue", arguments: { owner: "acme", n: 1 } });
  });

  it("sends the client default agent", async () => {
    const { portless, requests } = setup([json(me), json(toolCall)], { agent: "default-bot" });
    await portless.me();
    await portless.tools.call("github.get_issue");
    expect(requests[0]?.headers.get("x-portless-agent")).toBe("default-bot");
    expect(requests[1]?.headers.get("x-portless-agent")).toBe("default-bot");
    expect(requests[1]?.body).toEqual({ tool: "github.get_issue" });
  });

  it("per-call agent wins over the client default", async () => {
    const { portless, requests } = setup([json(toolCall)], { agent: "default-bot" });
    await portless.tools.call("github.get_issue", {}, { agent: "per-call" });
    expect(requests[0]?.headers.get("x-portless-agent")).toBe("per-call");
    expect(requests[0]?.body).toEqual({
      tool: "github.get_issue",
      arguments: {},
      agent: "per-call",
    });
  });

  it("extra headers are sent but cannot override Authorization or SDK headers", async () => {
    const { portless, requests } = setup([json(me)], {
      headers: {
        authorization: "Bearer pl_live_attacker",
        AUTHORIZATION: "Bearer pl_live_attacker2",
        "X-Portless-Client": "spoof",
        "X-Trace": "abc",
      },
    });
    await portless.me();
    expect(requests[0]?.headers.get("authorization")).toBe(`Bearer ${TEST_KEY}`);
    expect(requests[0]?.headers.get("x-portless-client")).toBe(`portless-sdk-js/${VERSION}`);
    expect(requests[0]?.headers.get("x-trace")).toBe("abc");
  });

  it("uses the global fetch bound to globalThis by default", async () => {
    const globalFetch = vi.fn(function (this: unknown) {
      expect(this).toBe(globalThis);
      return Promise.resolve(json(me));
    });
    vi.stubGlobal("fetch", globalFetch);
    const portless = new Portless({ apiKey: TEST_KEY, baseUrl: "https://gw.test" });
    await expect(portless.me()).resolves.toEqual(me);
    expect(globalFetch).toHaveBeenCalledOnce();
  });
});

describe("responses", () => {
  it("parses JSON bodies", async () => {
    const { portless } = setup([json(me)]);
    await expect(portless.me()).resolves.toEqual(me);
  });

  it("rejects a non-JSON 200 with ServerError invalid_response", async () => {
    const { portless } = setup([new Response("<html>ok</html>", { status: 200 })]);
    const error = await portless.me().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerError);
    expect(error).toMatchObject({ code: "invalid_response", status: 200 });
  });

  it("rejects responses with the wrong shape", async () => {
    const { portless } = setup([
      json({ nope: true }),
      json([1]),
      json({ tool: "x", result: null }),
    ]);
    await expect(portless.servers.list()).rejects.toMatchObject({ code: "invalid_response" });
    await expect(portless.me()).rejects.toMatchObject({ code: "invalid_response" });
    await expect(portless.tools.call("a.b")).rejects.toMatchObject({ code: "invalid_response" });
  });
});

describe("network failures", () => {
  it("wraps fetch rejections in ConnectionError", async () => {
    const cause = new TypeError("fetch failed");
    const { portless } = setup([cause], { maxRetries: 0 });
    const error = (await portless.me().catch((e: unknown) => e)) as ConnectionError;
    expect(error).toBeInstanceOf(ConnectionError);
    expect(error.code).toBe("connection_error");
    expect(error.cause).toBe(cause);
    expect(error.message).toBe(
      "Could not reach the Portless gateway at https://gw.test: fetch failed",
    );
  });

  it("wraps non-Error rejections", async () => {
    const { portless } = setup([() => Promise.reject("weird")], { maxRetries: 0 });
    const error = (await portless.me().catch((e: unknown) => e)) as ConnectionError;
    expect(error.message).toBe("Could not reach the Portless gateway at https://gw.test");
  });

  it("wraps body read failures", async () => {
    const broken = {
      ok: true,
      status: 200,
      statusText: "OK",
      headers: new Headers(),
      text: () => Promise.reject(new TypeError("terminated")),
    } as unknown as Response;
    const { portless } = setup([() => broken], { maxRetries: 0 });
    await expect(portless.me()).rejects.toBeInstanceOf(ConnectionError);
  });
});

describe("timeouts and cancellation", () => {
  it("throws TimeoutError when the client timeout fires", async () => {
    const fetch = vi.fn(hangingFetch());
    const portless = new Portless({ apiKey: TEST_KEY, fetch, timeoutMs: 20 });
    const error = (await portless.me().catch((e: unknown) => e)) as TimeoutError;
    expect(error).toBeInstanceOf(TimeoutError);
    expect(error.code).toBe("timeout");
    expect(error.message).toBe("Request to GET /api/v1/me timed out after 20ms.");
    // A timeout is not retried, even for GETs.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("per-call timeout overrides the client timeout", async () => {
    const fetch = vi.fn(hangingFetch());
    const portless = new Portless({ apiKey: TEST_KEY, fetch, timeoutMs: 60_000 });
    const error = await portless.tools.call("a.b", {}, { timeoutMs: 15 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TimeoutError);
    await expect(portless.servers.list({ timeoutMs: 15 })).rejects.toBeInstanceOf(TimeoutError);
  });

  it("user abort rejects with AbortError (not TimeoutError) and is not retried", async () => {
    const fetch = vi.fn(hangingFetch());
    const portless = new Portless({ apiKey: TEST_KEY, fetch, timeoutMs: 60_000, maxRetries: 5 });
    const controller = new AbortController();
    const pending = portless.tools.call("a.b", {}, { signal: controller.signal, retry: true });
    setTimeout(() => controller.abort(), 5);
    const error = await pending.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(TimeoutError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("an already-aborted signal rejects without calling fetch", async () => {
    const { portless, fetch } = setup([json(me)]);
    const error = await portless.me({ signal: AbortSignal.abort() }).catch((e: unknown) => e);
    expect((error as DOMException).name).toBe("AbortError");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a custom abort reason is passed through", async () => {
    const portless = new Portless({ apiKey: TEST_KEY, fetch: hangingFetch() });
    const controller = new AbortController();
    const reason = new Error("user navigated away");
    const pending = portless.me({ signal: controller.signal });
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
  });

  it("aborting during the retry backoff stops retries", async () => {
    vi.useFakeTimers();
    const { portless, fetch } = setup([json({}, 503)], { maxRetries: 3 });
    const controller = new AbortController();
    const pending = portless.me({ signal: controller.signal }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    controller.abort();
    const error = await pending;
    expect((error as DOMException).name).toBe("AbortError");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("clears its timer and listener after success", async () => {
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    const { portless } = setup([json(me)]);
    await portless.me({ signal: controller.signal });
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });
});
