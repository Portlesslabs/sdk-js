import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionError, Portless, type PortlessOptions, ServerError } from "../../src/index";
import {
  backoffDelay,
  isRetryableStatus,
  parseRetryAfter,
  RETRY_AFTER_MAX_MS,
  RETRY_BASE_MS,
  RETRY_CAP_MS,
  sleep,
} from "../../src/retry";
import { json, mockFetch, type Responder } from "../fixtures/mock-fetch";
import { errorBody, me, servers, TEST_KEY, toolCall, tools } from "../fixtures/responses";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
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

/** Runs `promise` to completion while advancing fake timers. */
async function settle<T>(promise: Promise<T>): Promise<T | unknown> {
  const result = promise.then(
    (value) => value,
    (error: unknown) => error,
  );
  await vi.runAllTimersAsync();
  return result;
}

const err = (status: number, code = `code_${status}`, headers: Record<string, string> = {}) =>
  json(errorBody(code, "x"), status, headers);

describe("backoff", () => {
  it("uses full jitter within [0, min(cap, base*2^n))", () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const ceiling = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** attempt);
      expect(backoffDelay(attempt, () => 0)).toBe(0);
      expect(backoffDelay(attempt, () => 0.999999)).toBe(Math.floor(0.999999 * ceiling));
      const random = backoffDelay(attempt);
      expect(random).toBeGreaterThanOrEqual(0);
      expect(random).toBeLessThan(ceiling);
    }
    expect(backoffDelay(0, () => 0.5)).toBe(150);
    expect(backoffDelay(1, () => 0.5)).toBe(300);
    expect(backoffDelay(20, () => 0.5)).toBe(2000);
    expect(backoffDelay(-1, () => 0.5)).toBe(150);
  });

  it("classifies retryable statuses", () => {
    expect([502, 503, 504].every(isRetryableStatus)).toBe(true);
    expect([undefined, 200, 400, 401, 403, 404, 429, 500, 501].some(isRetryableStatus)).toBe(false);
  });
});

describe("parseRetryAfter", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  it.each([
    [null, undefined],
    [undefined, undefined],
    ["", undefined],
    ["soon", undefined],
    ["0", 0],
    ["2", 2000],
    ["1.5", 1500],
    ["999999", RETRY_AFTER_MAX_MS],
    ["Thu, 01 Jan 2026 00:00:03 GMT", 3000],
    ["Wed, 31 Dec 2025 23:59:00 GMT", 0],
  ])("%j -> %j", (value, expected) => {
    expect(parseRetryAfter(value, now)).toBe(expected);
  });
});

describe("sleep", () => {
  it("resolves after the delay", async () => {
    let done = false;
    void sleep(100).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(99);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it("rejects immediately for an aborted signal", async () => {
    await expect(sleep(100, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("which requests retry", () => {
  it.each([502, 503, 504])("GET is retried on %i", async (status) => {
    const { portless, fetch } = setup([err(status), err(status), json(me)]);
    await expect(settle(portless.me())).resolves.toEqual(me);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("GET is retried on network errors", async () => {
    const { portless, fetch } = setup([new TypeError("fetch failed"), json({ servers })]);
    await expect(settle(portless.servers.list())).resolves.toEqual(servers);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("all idempotent GETs retry: me, servers.list, tools.list", async () => {
    const a = setup([err(503), json(me)]);
    await expect(settle(a.portless.me())).resolves.toEqual(me);
    const b = setup([err(503), json({ servers })]);
    await expect(settle(b.portless.servers.list())).resolves.toEqual(servers);
    const c = setup([err(503), json({ tools })]);
    await expect(settle(c.portless.tools.list({ enabled: true }))).resolves.toEqual(tools);
    expect([a, b, c].map((s) => s.fetch.mock.calls.length)).toEqual([2, 2, 2]);
  });

  it.each([400, 401, 403, 404, 405, 422, 429, 500, 501])(
    "GET is NOT retried on %i",
    async (status) => {
      const { portless, fetch } = setup([err(status), json(me)]);
      const error = await settle(portless.me());
      expect(error).toMatchObject({ status });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("tools.call is not retried by default", async () => {
    const { portless, fetch } = setup([err(503), json(toolCall)]);
    expect(await settle(portless.tools.call("github.get_issue"))).toBeInstanceOf(ServerError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tools.call is not retried on network errors by default", async () => {
    const { portless, fetch } = setup([new TypeError("fetch failed"), json(toolCall)]);
    expect(await settle(portless.tools.call("github.get_issue"))).toBeInstanceOf(ConnectionError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tools.call retries with retry: true", async () => {
    const { portless, fetch } = setup([err(502, "upstream_unreachable"), err(503), json(toolCall)]);
    const call = await settle(portless.tools.call("github.get_issue", {}, { retry: true }));
    expect(call).toMatchObject({ tool: "github.get_issue" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("tools.run honours retry: true too", async () => {
    const { portless, fetch } = setup([err(503), json(toolCall)]);
    await settle(portless.tools.run("github.get_issue", {}, { retry: true }));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("tools.call with retry: true still does not retry 501", async () => {
    const { portless, fetch } = setup([err(501, "transport_not_supported"), json(toolCall)]);
    await settle(portless.tools.call("local.read_file", {}, { retry: true }));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("servers.sync is never retried", async () => {
    const { portless, fetch } = setup([err(503), json({})]);
    expect(await settle(portless.servers.sync("srv_github"))).toBeInstanceOf(ServerError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("maxRetries", () => {
  it.each([0, 1, 2, 4])("total attempts = 1 + maxRetries (%i)", async (maxRetries) => {
    const { portless, fetch } = setup([err(503)], { maxRetries });
    const error = await settle(portless.me());
    expect(error).toBeInstanceOf(ServerError);
    expect(fetch).toHaveBeenCalledTimes(1 + maxRetries);
  });

  it("defaults to 2 retries", async () => {
    const { portless, fetch } = setup([err(504)]);
    await settle(portless.me());
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe("delays", () => {
  it("backs off with jitter between attempts", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { portless, fetch } = setup([err(503), err(503), json(me)]);
    const pending = portless.me();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(149);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); // 0.5 * 300
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(299);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1); // 0.5 * 600
    expect(fetch).toHaveBeenCalledTimes(3);
    await expect(pending).resolves.toEqual(me);
  });

  it("honours Retry-After instead of backoff", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { portless, fetch } = setup([err(503, "x", { "retry-after": "2" }), json(me)]);
    const pending = portless.me();
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await expect(pending).resolves.toEqual(me);
  });

  it("honours an HTTP-date Retry-After", async () => {
    vi.setSystemTime(Date.parse("2026-01-01T00:00:00Z"));
    const { portless, fetch } = setup([
      err(502, "upstream_error", { "retry-after": "Thu, 01 Jan 2026 00:00:01 GMT" }),
      json(me),
    ]);
    const pending = portless.me();
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual(me);
  });
});
