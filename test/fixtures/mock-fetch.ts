import { vi } from "vitest";
import type { FetchLike } from "../../src/index";

export interface RecordedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
  signal: AbortSignal | undefined;
}

export type Responder = Response | Error | ((req: RecordedRequest) => Response | Promise<Response>);

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/**
 * A fetch mock that replies with `responders` in order (the last one repeats) and records requests.
 */
export function mockFetch(...responders: Responder[]) {
  const requests: RecordedRequest[] = [];
  let index = 0;
  const fn = vi.fn<FetchLike>(async (input, init) => {
    const req: RecordedRequest = {
      url: input,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      signal: init?.signal ?? undefined,
    };
    requests.push(req);
    const responder = responders[Math.min(index++, responders.length - 1)];
    if (responder === undefined) throw new Error("mockFetch: no responders");
    if (responder instanceof Error) throw responder;
    if (typeof responder === "function") return responder(req);
    return responder.clone();
  });
  return { fetch: fn, requests };
}

/** A fetch that never resolves until its signal aborts (then rejects like the platform does). */
export function hangingFetch(): FetchLike {
  return (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      const fail = () => reject(signal?.reason ?? new DOMException("aborted", "AbortError"));
      if (signal?.aborted) fail();
      signal?.addEventListener("abort", fail, { once: true });
    });
}
