/**
 * The HTTP layer around `fetch`.
 *
 * Adds auth and client headers, enforces timeouts, forwards cancellation, retries
 * idempotent requests and turns non-2xx responses into typed errors.
 */

import {
  ConnectionError,
  fromResponse,
  PortlessError,
  ServerError,
  TimeoutError,
  ValidationError,
} from "./errors";
import { abortReason, backoffDelay, isRetryableStatus, parseRetryAfter, sleep } from "./retry";
import type { FetchLike } from "./types";
import { VERSION } from "./version";

/** Resolved client configuration used by {@link HttpClient}. */
export interface HttpClientConfig {
  apiKey: string;
  baseUrl: string;
  agent: string | undefined;
  timeoutMs: number;
  maxRetries: number;
  fetch: FetchLike;
  headers: Record<string, string>;
}

/** One logical API request (possibly several attempts). */
export interface HttpRequest {
  method: "GET" | "POST";
  /** Path below the base URL, starting with `/api/v1`. */
  path: string;
  query?: Record<string, string>;
  /** JSON body. `undefined` sends no body. */
  body?: unknown;
  agent?: string | undefined;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  /** Retry transient failures. Defaults to `true` for GET, `false` otherwise. */
  retry?: boolean | undefined;
}

/** The value sent as `X-Portless-Client` (and `User-Agent` where allowed). */
export const CLIENT_ID = `portless-sdk-js/${VERSION}`;

/** Redacted form of an API key, safe for output. */
export const REDACTED_KEY = "pl_live_****";

/** Largest delay `setTimeout` accepts. */
const MAX_TIMER_MS = 2_147_483_647;

/** Retry-After value of a failed attempt, kept off the public error object. */
const retryAfterMs = new WeakMap<object, number>();

/** Browsers forbid setting `User-Agent`; everywhere else we set it. */
function canSetUserAgent(): boolean {
  return typeof (globalThis as { document?: unknown }).document === "undefined";
}

/** Throws a {@link ValidationError} unless `value` is a header-safe string. */
export function assertHeaderValue(value: string, what: string): void {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting them is the point.
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    throw new ValidationError(`${what} must not contain control characters or newlines.`, {
      code: "invalid_option",
    });
  }
}

/** Fetch wrapper: auth headers, timeouts, cancellation, retries and error mapping. */
export class HttpClient {
  readonly #config: HttpClientConfig;

  constructor(config: HttpClientConfig) {
    this.#config = config;
  }

  /** Performs the request, retrying when allowed, and returns the parsed JSON body. */
  async request<T>(req: HttpRequest): Promise<T> {
    const retry = req.retry ?? req.method === "GET";
    const maxRetries = retry ? this.#config.maxRetries : 0;
    for (let attempt = 0; ; attempt++) {
      if (req.signal?.aborted) throw abortReason(req.signal);
      try {
        return await this.#attempt<T>(req);
      } catch (error) {
        if (attempt >= maxRetries || !isRetryable(error)) throw error;
        const delay = retryAfterMs.get(error as object) ?? backoffDelay(attempt);
        await sleep(delay, req.signal);
      }
    }
  }

  /** Removes the API key from any text. */
  redact(text: string): string {
    return text.split(this.#config.apiKey).join(REDACTED_KEY);
  }

  #headers(req: HttpRequest): Headers {
    const headers = new Headers(this.#config.headers);
    headers.set("Authorization", `Bearer ${this.#config.apiKey}`);
    headers.set("Accept", "application/json");
    headers.set("X-Portless-Client", CLIENT_ID);
    if (canSetUserAgent()) headers.set("User-Agent", CLIENT_ID);
    const agent = req.agent ?? this.#config.agent;
    if (agent !== undefined) headers.set("X-Portless-Agent", agent);
    if (req.body !== undefined) headers.set("Content-Type", "application/json");
    return headers;
  }

  async #attempt<T>(req: HttpRequest): Promise<T> {
    const url = new URL(this.#config.baseUrl + req.path);
    for (const [key, value] of Object.entries(req.query ?? {})) url.searchParams.set(key, value);

    const timeoutMs = Math.min(req.timeoutMs ?? this.#config.timeoutMs, MAX_TIMER_MS);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const userSignal = req.signal;
    const onUserAbort = (): void => controller.abort(userSignal?.reason);
    userSignal?.addEventListener("abort", onUserAbort, { once: true });

    const fail = (error: unknown): unknown => {
      if (userSignal?.aborted) return abortReason(userSignal);
      if (timedOut) {
        return new TimeoutError(
          `Request to ${req.method} ${req.path} timed out after ${timeoutMs}ms.`,
          {
            code: "timeout",
            cause: error,
          },
        );
      }
      const detail =
        error instanceof Error && error.message ? `: ${this.redact(error.message)}` : "";
      return new ConnectionError(`Could not reach the Portless gateway at ${url.origin}${detail}`, {
        code: "connection_error",
        cause: error,
      });
    };

    try {
      let response: Response;
      let body: string;
      try {
        response = await this.#config.fetch(url.toString(), {
          method: req.method,
          headers: this.#headers(req),
          ...(req.body === undefined ? {} : { body: JSON.stringify(req.body) }),
          signal: controller.signal,
        });
        body = await response.text();
      } catch (error) {
        throw fail(error);
      }

      if (!response.ok) {
        const error = fromResponse({
          status: response.status,
          statusText: response.statusText,
          body,
          headers: response.headers,
          redact: (text) => this.redact(text),
        });
        const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
        if (retryAfter !== undefined) retryAfterMs.set(error, retryAfter);
        throw error;
      }

      try {
        return JSON.parse(body) as T;
      } catch (error) {
        throw new ServerError(
          `Portless gateway returned HTTP ${response.status} with a body that is not valid JSON.`,
          {
            status: response.status,
            code: "invalid_response",
            requestId: response.headers.get("x-request-id") ?? undefined,
            cause: error,
          },
        );
      }
    } finally {
      clearTimeout(timer);
      userSignal?.removeEventListener("abort", onUserAbort);
    }
  }
}

function isRetryable(error: unknown): boolean {
  if (error instanceof ConnectionError) return true;
  return error instanceof PortlessError && isRetryableStatus(error.status);
}
