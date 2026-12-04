/**
 * `portless.servers`: list and sync the workspace's upstream MCP servers.
 */

import { ValidationError } from "../errors";
import type { HttpClient } from "../http";
import type { RequestOptions, Server, SyncResult } from "../types";
import { checkRequestOptions, expectArray, expectObject } from "./shared";

/** Upstream MCP servers registered in the dashboard. */
export class ServersResource {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  /** Lists the workspace's servers. Retried on transient failures. */
  async list(options?: RequestOptions): Promise<Server[]> {
    checkRequestOptions(options);
    const payload = await this.#http.request<unknown>({
      method: "GET",
      path: "/api/v1/servers",
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
    });
    return expectArray<Server>(payload, "servers", "GET /api/v1/servers");
  }

  /**
   * Re-reads the server's tool list from the upstream and updates Portless.
   * Not retried automatically.
   */
  async sync(serverId: string, options?: RequestOptions): Promise<SyncResult> {
    if (typeof serverId !== "string" || serverId.trim() === "") {
      throw new ValidationError("serverId must be a non-empty string.", {
        code: "invalid_server_id",
      });
    }
    checkRequestOptions(options);
    const payload = await this.#http.request<unknown>({
      method: "POST",
      path: `/api/v1/servers/${encodeURIComponent(serverId)}/sync`,
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
      retry: false,
    });
    return expectObject<SyncResult>(payload, "POST /api/v1/servers/{id}/sync");
  }
}
