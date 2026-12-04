/**
 * Error classes, and the mapping from gateway responses to them.
 *
 * A response is classified by its `error.code` first and by its HTTP status second,
 * so unknown codes still land in a sensible class.
 */

import type { ToolCall } from "./tool-call";

/** Options accepted by every {@link PortlessError} constructor. */
export interface PortlessErrorOptions {
  /** Machine-readable error code, e.g. `tool_disabled`. */
  code: string;
  /** HTTP status, when the error came from a response. */
  status?: number | undefined;
  /** Request id from the gateway's response headers, if present. */
  requestId?: string | undefined;
  /** Underlying error. */
  cause?: unknown;
}

/**
 * Base class of every error thrown by the SDK.
 * Messages never contain the API key.
 */
export class PortlessError extends Error {
  override name = "PortlessError";
  /** HTTP status, when the error came from a gateway response. */
  readonly status: number | undefined;
  /** Machine-readable error code (the gateway's `error.code`, or an SDK code for local errors). */
  readonly code: string;
  /** Gateway request id, useful when contacting support. */
  readonly requestId: string | undefined;

  constructor(message: string, options: PortlessErrorOptions) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.code = options.code;
    this.status = options.status;
    this.requestId = options.requestId;
  }

  /** A JSON-safe summary (no stack, no cause). */
  toJSON(): { name: string; message: string; code: string; status?: number; requestId?: string } {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      ...(this.status === undefined ? {} : { status: this.status }),
      ...(this.requestId === undefined ? {} : { requestId: this.requestId }),
    };
  }
}

/**
 * 401: missing, unknown or revoked API key (`missing_api_key`, `invalid_api_key`).
 * Also thrown by the constructor when no valid key is configured.
 */
export class AuthenticationError extends PortlessError {
  override name = "AuthenticationError";
}

/** 403: the tool is switched off in the dashboard (`tool_disabled`). */
export class PermissionError extends PortlessError {
  override name = "PermissionError";
}

/** 404: unknown tool or server (`tool_not_found`, `server_not_found`). */
export class NotFoundError extends PortlessError {
  override name = "NotFoundError";
}

/** 400 / 405 / 422 from the gateway, or input rejected locally before sending. */
export class ValidationError extends PortlessError {
  override name = "ValidationError";
}

/**
 * 501 / 502: the upstream MCP server could not be used.
 * Check `code`: `transport_not_supported` (stdio server, 501), `upstream_error`
 * or `upstream_unreachable`.
 */
export class UpstreamError extends PortlessError {
  override name = "UpstreamError";
}

/** Any other 5xx from the gateway (`credentials_unavailable`, `internal_error`, 503, 504, ...). */
export class ServerError extends PortlessError {
  override name = "ServerError";
}

/** The request never got a response: DNS, TCP, TLS or similar network failure. */
export class ConnectionError extends PortlessError {
  override name = "ConnectionError";
}

/** The SDK's own timeout (`timeoutMs`) fired. Not thrown for user aborts. */
export class TimeoutError extends PortlessError {
  override name = "TimeoutError";
}

/** Thrown only by `tools.run()` when the tool ran but returned `isError: true`. */
export class ToolExecutionError extends PortlessError {
  override name = "ToolExecutionError";
  /** The full call, including `result` and `text`. */
  readonly toolCall: ToolCall;

  constructor(message: string, options: PortlessErrorOptions & { toolCall: ToolCall }) {
    super(message, options);
    this.toolCall = options.toolCall;
  }
}

type ErrorClass = new (message: string, options: PortlessErrorOptions) => PortlessError;

const CLASS_BY_CODE: Readonly<Record<string, ErrorClass>> = {
  invalid_json: ValidationError,
  invalid_request: ValidationError,
  method_not_allowed: ValidationError,
  invalid_endpoint: ValidationError,
  endpoint_not_allowed: ValidationError,
  missing_api_key: AuthenticationError,
  invalid_api_key: AuthenticationError,
  tool_disabled: PermissionError,
  tool_not_found: NotFoundError,
  server_not_found: NotFoundError,
  credentials_unavailable: ServerError,
  internal_error: ServerError,
  transport_not_supported: UpstreamError,
  upstream_error: UpstreamError,
  upstream_unreachable: UpstreamError,
};

/** Picks the error class for a gateway error: by `error.code` first, then by HTTP status. */
export function errorClassFor(status: number, code: string | undefined): ErrorClass {
  if (code !== undefined && Object.hasOwn(CLASS_BY_CODE, code)) {
    return CLASS_BY_CODE[code] as ErrorClass;
  }
  if (status === 401) return AuthenticationError;
  if (status === 403) return PermissionError;
  if (status === 404) return NotFoundError;
  if (status === 400 || status === 405 || status === 422) return ValidationError;
  if (status === 501 || status === 502) return UpstreamError;
  if (status >= 500) return ServerError;
  return PortlessError;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Extracts `{ error: { code, message } }` from a response body, tolerating anything else. */
export function parseErrorBody(body: string): { code?: string; message?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};
  const error = parsed.error;
  if (isRecord(error)) {
    return {
      ...(typeof error.code === "string" && error.code !== "" ? { code: error.code } : {}),
      ...(typeof error.message === "string" && error.message !== ""
        ? { message: error.message }
        : {}),
    };
  }
  // Some proxies return `{ "message": "..." }` or `{ "error": "..." }`.
  if (typeof error === "string" && error !== "") return { message: error };
  if (typeof parsed.message === "string" && parsed.message !== "") {
    return { message: parsed.message };
  }
  return {};
}

function describeNonJsonBody(status: number, statusText: string, body: string): string {
  const label = statusText ? `HTTP ${status} ${statusText}` : `HTTP ${status}`;
  const trimmed = body.trim();
  if (trimmed === "") return `Portless gateway returned ${label} with an empty body.`;
  // Short plain-text bodies are useful; HTML error pages from proxies are not.
  if (!trimmed.startsWith("<") && trimmed.length <= 200) {
    return `Portless gateway returned ${label}: ${trimmed}`;
  }
  return (
    `Portless gateway returned ${label} with a non-JSON body ` +
    "(likely from a proxy or load balancer)."
  );
}

/** Input for {@link fromResponse}. */
export interface ErrorResponseInfo {
  status: number;
  statusText: string;
  body: string;
  headers: Headers;
  /** Removes secrets from any text that ends up in the error message. */
  redact: (text: string) => string;
}

/** Builds the right {@link PortlessError} subclass for a non-2xx gateway response. */
export function fromResponse(info: ErrorResponseInfo): PortlessError {
  const { code, message } = parseErrorBody(info.body);
  const requestId =
    info.headers.get("x-request-id") ?? info.headers.get("x-vercel-id") ?? undefined;
  const text = message ?? describeNonJsonBody(info.status, info.statusText, info.body);
  const ErrorCtor = errorClassFor(info.status, code);
  return new ErrorCtor(info.redact(text), {
    status: info.status,
    code: code ?? `http_${info.status}`,
    requestId,
  });
}
