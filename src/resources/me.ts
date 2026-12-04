/**
 * `portless.me()`: who the current API key belongs to.
 */

import type { HttpClient } from "../http";
import type { Me, RequestOptions } from "../types";
import { checkRequestOptions, expectObject } from "./shared";

/** `GET /api/v1/me`. */
export class MeResource {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  /** Returns the workspace, key and agent the current credentials resolve to. */
  async get(options?: RequestOptions): Promise<Me> {
    checkRequestOptions(options);
    const payload = await this.#http.request<unknown>({
      method: "GET",
      path: "/api/v1/me",
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
    });
    return expectObject<Me>(payload, "GET /api/v1/me");
  }
}
