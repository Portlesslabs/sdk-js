/**
 * The `Portless` client.
 *
 * Resolves options and environment variables, validates the API key and base URL,
 * and wires the resources (`servers`, `tools`, `mcp`) to one shared HTTP client.
 */

import { readEnv } from "./env";
import { AuthenticationError, ValidationError } from "./errors";
import { assertHeaderValue, HttpClient, REDACTED_KEY } from "./http";
import { McpResource } from "./resources/mcp";
import { MeResource } from "./resources/me";
import { ServersResource } from "./resources/servers";
import { checkAgent, checkTimeout } from "./resources/shared";
import { ToolsResource } from "./resources/tools";
import type { FetchLike, Me, PortlessOptions, RequestOptions } from "./types";

/** Production gateway. */
export const DEFAULT_BASE_URL = "https://www.initpbj.dev";
/** Default per-request timeout. */
export const DEFAULT_TIMEOUT_MS = 60_000;
/** Default retries for idempotent requests. */
export const DEFAULT_MAX_RETRIES = 2;
/** Every Portless API key starts with this prefix. */
export const API_KEY_PREFIX = "pl_live_";

/** Safe, secret-free description of a client (used by `toJSON` and inspection). */
export interface PortlessDescription {
  baseUrl: string;
  apiKey: typeof REDACTED_KEY;
  agent?: string;
  timeoutMs: number;
  maxRetries: number;
}

/**
 * Client for the Portless MCP gateway.
 *
 * ```ts
 * const portless = new Portless(); // reads PORTLESS_API_KEY
 * const call = await portless.tools.call("github.get_issue", {
 *   owner: "acme",
 *   repo: "app",
 *   issue_number: 1,
 * });
 * console.log(call.text);
 * ```
 *
 * **Security:** do not construct a client with a real API key in browser code. Anything shipped
 * to a browser can be read by its user. Call Portless from a server, Worker or edge function.
 */
export class Portless {
  /** Upstream MCP servers. */
  readonly servers: ServersResource;
  /** Tools: list, call, run. */
  readonly tools: ToolsResource;
  /** MCP client config helpers. */
  readonly mcp: McpResource;
  /** Normalised gateway base URL (no trailing slash). */
  readonly baseUrl: string;
  /** Default agent sent as `X-Portless-Agent`, if configured. */
  readonly agent: string | undefined;
  /** Per-request timeout in milliseconds. */
  readonly timeoutMs: number;
  /** Retries for idempotent requests. */
  readonly maxRetries: number;

  readonly #me: MeResource;

  /**
   * @throws {@link AuthenticationError} (`missing_api_key`) when no key is given or found in
   * `PORTLESS_API_KEY`, or (`invalid_api_key`) when the key does not start with `pl_live_`.
   * @throws {@link ValidationError} for other invalid options.
   */
  constructor(options: PortlessOptions = {}) {
    if (typeof options !== "object" || options === null) {
      throw new ValidationError("Options must be an object.", { code: "invalid_option" });
    }
    const apiKey = resolveApiKey(options.apiKey);
    this.baseUrl = resolveBaseUrl(options.baseUrl);

    checkAgent(options.agent, "agent");
    this.agent = options.agent;

    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    checkTimeout(this.timeoutMs, "timeoutMs");

    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    if (!Number.isInteger(this.maxRetries) || this.maxRetries < 0) {
      throw new ValidationError("maxRetries must be a non-negative integer.", {
        code: "invalid_option",
      });
    }

    const fetchImpl = resolveFetch(options.fetch);
    const headers = resolveHeaders(options.headers);

    const http = new HttpClient({
      apiKey,
      baseUrl: this.baseUrl,
      agent: this.agent,
      timeoutMs: this.timeoutMs,
      maxRetries: this.maxRetries,
      fetch: fetchImpl,
      headers,
    });
    this.#me = new MeResource(http);
    this.servers = new ServersResource(http);
    this.tools = new ToolsResource(http);
    this.mcp = new McpResource(apiKey, this.baseUrl, this.agent);
  }

  /** `GET /api/v1/me`: the workspace, key and agent these credentials resolve to. */
  me(options?: RequestOptions): Promise<Me> {
    return this.#me.get(options);
  }

  /** Secret-free JSON form. The API key is always shown as `pl_live_****`. */
  toJSON(): PortlessDescription {
    return {
      baseUrl: this.baseUrl,
      apiKey: REDACTED_KEY,
      ...(this.agent === undefined ? {} : { agent: this.agent }),
      timeoutMs: this.timeoutMs,
      maxRetries: this.maxRetries,
    };
  }

  /** Secret-free string form. */
  toString(): string {
    return `Portless(${JSON.stringify(this.toJSON())})`;
  }

  /** Node.js `util.inspect` / `console.log` output, without the key. */
  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return this.toString();
  }

  /** Deno `Deno.inspect` / `console.log` output, without the key. */
  [Symbol.for("Deno.customInspect")](): string {
    return this.toString();
  }
}

function resolveApiKey(explicit: unknown): string {
  if (explicit !== undefined && typeof explicit !== "string") {
    throw new AuthenticationError("apiKey must be a string.", { code: "invalid_api_key" });
  }
  const key = (typeof explicit === "string" ? explicit.trim() : "") || readEnv("PORTLESS_API_KEY");
  if (key === undefined || key === "") {
    throw new AuthenticationError(
      "No Portless API key found. Pass `apiKey` or set the PORTLESS_API_KEY " +
        "environment variable. Create a key in the Portless dashboard.",
      { code: "missing_api_key" },
    );
  }
  // Never echo the key (or any part of it beyond the public prefix) in messages.
  if (!key.startsWith(API_KEY_PREFIX) || key.length === API_KEY_PREFIX.length || /\s/.test(key)) {
    throw new AuthenticationError(
      `Invalid Portless API key: keys start with "${API_KEY_PREFIX}" and contain no whitespace.`,
      { code: "invalid_api_key" },
    );
  }
  assertHeaderValue(key, "apiKey");
  return key;
}

function resolveBaseUrl(explicit: unknown): string {
  if (explicit !== undefined && typeof explicit !== "string") {
    throw new ValidationError("baseUrl must be a string.", { code: "invalid_base_url" });
  }
  const raw =
    (typeof explicit === "string" ? explicit.trim() : "") ||
    readEnv("PORTLESS_BASE_URL") ||
    DEFAULT_BASE_URL;
  const normalised = raw.replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(normalised);
  } catch {
    throw new ValidationError(`Invalid baseUrl ${JSON.stringify(normalised)}: not a URL.`, {
      code: "invalid_base_url",
    });
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ValidationError("baseUrl must use http: or https:.", { code: "invalid_base_url" });
  }
  if (parsed.search || parsed.hash) {
    throw new ValidationError("baseUrl must not contain a query string or fragment.", {
      code: "invalid_base_url",
    });
  }
  return normalised;
}

function resolveFetch(explicit: FetchLike | undefined): FetchLike {
  if (explicit !== undefined) {
    if (typeof explicit !== "function") {
      throw new ValidationError("fetch must be a function.", { code: "invalid_option" });
    }
    return explicit;
  }
  const globalFetch = (globalThis as { fetch?: FetchLike }).fetch;
  if (typeof globalFetch !== "function") {
    throw new ValidationError(
      "No global fetch found. Use Node.js 18+ or pass a `fetch` implementation.",
      { code: "fetch_unavailable" },
    );
  }
  // Bind so runtimes that require `this === globalThis` (browsers, Workers) don't throw.
  return (input, init) => globalFetch.call(globalThis, input, init);
}

function resolveHeaders(explicit: unknown): Record<string, string> {
  if (explicit === undefined) return {};
  if (typeof explicit !== "object" || explicit === null || Array.isArray(explicit)) {
    throw new ValidationError("headers must be an object of string values.", {
      code: "invalid_option",
    });
  }
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(explicit)) {
    if (typeof value !== "string") {
      throw new ValidationError(`Header ${JSON.stringify(name)} must be a string.`, {
        code: "invalid_option",
      });
    }
    if (name.toLowerCase() === "authorization") continue; // never overridable
    assertHeaderValue(value, `Header ${JSON.stringify(name)}`);
    try {
      new Headers([[name, value]]);
    } catch {
      throw new ValidationError(`Invalid header name ${JSON.stringify(name)}.`, {
        code: "invalid_option",
      });
    }
    headers[name] = value;
  }
  return headers;
}
