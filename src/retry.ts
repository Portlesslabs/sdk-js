/**
 * Retry policy: which failures are retryable, exponential backoff with full jitter,
 * `Retry-After` parsing and an abortable `sleep`.
 */

/** Base delay of the exponential backoff, in milliseconds. */
export const RETRY_BASE_MS = 300;
/** Upper bound of a single backoff delay, in milliseconds. */
export const RETRY_CAP_MS = 4_000;
/** Upper bound for a server-sent `Retry-After`, so a bad header can't stall a request forever. */
export const RETRY_AFTER_MAX_MS = 60_000;

/**
 * HTTP statuses worth retrying (transient gateway or proxy failures).
 * 501 is permanent and never retried.
 */
export function isRetryableStatus(status: number | undefined): boolean {
  return status === 502 || status === 503 || status === 504;
}

/**
 * Exponential backoff with full jitter: a random delay in `[0, min(cap, base * 2^attempt))`.
 * `attempt` is 0 for the first retry.
 */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempt));
  return Math.floor(random() * ceiling);
}

/**
 * Parses a `Retry-After` header (delta-seconds or HTTP-date) into milliseconds.
 * Returns `undefined` for a missing or unparseable header. The result is clamped to
 * `[0, RETRY_AFTER_MAX_MS]`.
 */
export function parseRetryAfter(
  value: string | null | undefined,
  now: number = Date.now(),
): number | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  let ms: number;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    ms = Number(trimmed) * 1000;
  } else {
    const date = Date.parse(trimmed);
    if (Number.isNaN(date)) return undefined;
    ms = date - now;
  }
  return Math.min(RETRY_AFTER_MAX_MS, Math.max(0, Math.round(ms)));
}

/** The reason an aborted signal rejects with: its `reason`, or a platform `AbortError`. */
export function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("This operation was aborted", "AbortError");
}

/** Waits `ms` milliseconds; rejects with the abort reason if `signal` aborts first. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortReason(signal as AbortSignal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
