/**
 * `portless.mcp`: config helpers for MCP clients (Claude, Cursor, VS Code).
 */

import { ValidationError } from "../errors";
import type { McpClientConfig, McpConfigOptions, McpServerConfig } from "../types";
import { checkAgent } from "./shared";

/** Helpers for pointing MCP clients (Claude, Cursor, VS Code) at the gateway. No MCP dependency. */
export class McpResource {
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #agent: string | undefined;

  constructor(apiKey: string, baseUrl: string, agent: string | undefined) {
    this.#apiKey = apiKey;
    this.#baseUrl = baseUrl;
    this.#agent = agent;
  }

  /** The Streamable HTTP MCP endpoint: `${baseUrl}/api/v1/mcp`. */
  get url(): string {
    return `${this.#baseUrl}/api/v1/mcp`;
  }

  /**
   * Builds an `mcpServers` config block for MCP clients.
   *
   * **The returned object CONTAINS YOUR SECRET API KEY** in `headers.Authorization`.
   * Write it only to local, git-ignored config files. Never log it, commit it,
   * or send it to a browser.
   */
  config(options: McpConfigOptions = {}): McpClientConfig {
    const name = options.name ?? "portless";
    if (typeof name !== "string" || name.trim() === "") {
      throw new ValidationError("name must be a non-empty string.", { code: "invalid_option" });
    }
    const agent = options.agent ?? this.#agent;
    checkAgent(agent, "agent");
    const headers: McpServerConfig["headers"] = { Authorization: `Bearer ${this.#apiKey}` };
    if (agent !== undefined) headers["X-Portless-Agent"] = agent;
    return { mcpServers: { [name]: { url: this.url, headers } } };
  }
}
