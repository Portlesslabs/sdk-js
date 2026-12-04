/**
 * Validation helpers shared by the resources.
 */

import { ServerError, ValidationError } from "../errors";
import { assertHeaderValue } from "../http";
import type { RequestOptions } from "../types";

/** Validates `RequestOptions` shared by every method. */
export function checkRequestOptions(options: RequestOptions | undefined): void {
  if (options === undefined) return;
  if (typeof options !== "object" || options === null) {
    throw new ValidationError("Options must be an object.", { code: "invalid_option" });
  }
  if (options.timeoutMs !== undefined) checkTimeout(options.timeoutMs, "timeoutMs");
}

/** Validates a timeout value. */
export function checkTimeout(value: unknown, what: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new ValidationError(`${what} must be a positive number of milliseconds.`, {
      code: "invalid_option",
    });
  }
}

/** Validates an agent name/id. */
export function checkAgent(value: unknown, what: string): asserts value is string | undefined {
  if (value === undefined) return;
  if (typeof value !== "string" || value.trim() === "") {
    throw new ValidationError(`${what} must be a non-empty string.`, { code: "invalid_option" });
  }
  assertHeaderValue(value, what);
}

/** Throws a {@link ServerError} unless `payload[key]` is an array, which it returns. */
export function expectArray<T>(payload: unknown, key: string, endpoint: string): T[] {
  const value = isObject(payload) ? payload[key] : undefined;
  if (!Array.isArray(value)) {
    throw new ServerError(`Unexpected response from ${endpoint}: missing "${key}" array.`, {
      code: "invalid_response",
      status: 200,
    });
  }
  return value as T[];
}

/** Throws a {@link ServerError} unless `payload` is a JSON object. */
export function expectObject<T>(payload: unknown, endpoint: string): T {
  if (!isObject(payload)) {
    throw new ServerError(`Unexpected response from ${endpoint}: expected a JSON object.`, {
      code: "invalid_response",
      status: 200,
    });
  }
  return payload as T;
}

/** `true` for plain JSON objects (not arrays, not null). */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
