/**
 * `ToolCall`: the result of `tools.call()` with `isError`, `text` and `json()` helpers.
 */

import { PortlessError } from "./errors";
import type { CallToolResult, ToolCallResponse } from "./types";

/** The result of `tools.call()`: the raw gateway response plus convenience accessors. */
export class ToolCall {
  /** Qualified name of the tool that ran, e.g. `github.get_issue`. */
  readonly tool: string;
  /** Gateway-measured upstream latency in milliseconds. */
  readonly latencyMs: number;
  /** The MCP result exactly as the upstream returned it. */
  readonly result: CallToolResult;

  constructor(response: ToolCallResponse) {
    this.tool = response.tool;
    this.latencyMs = response.latencyMs;
    this.result = response.result;
  }

  /** `true` when the tool ran but reported failure (`result.isError === true`). */
  get isError(): boolean {
    return this.result.isError === true;
  }

  /** All `text` content parts joined with `"\n"`. Non-text parts are skipped. */
  get text(): string {
    const content = Array.isArray(this.result.content) ? this.result.content : [];
    const parts: string[] = [];
    for (const block of content) {
      if (block?.type === "text" && typeof block.text === "string") parts.push(block.text);
    }
    return parts.join("\n");
  }

  /**
   * The tool's JSON output: `structuredContent` when present, otherwise `JSON.parse(text)`.
   * The type parameter is not validated at runtime.
   *
   * @throws {@link PortlessError} with code `invalid_json` when there is no structured content and
   * the text is not valid JSON.
   */
  json<T = unknown>(): T {
    if (this.result.structuredContent !== undefined) return this.result.structuredContent as T;
    try {
      return JSON.parse(this.text) as T;
    } catch (error) {
      throw new PortlessError(
        `Tool ${this.tool} returned no structuredContent and its text is not valid JSON.`,
        { code: "invalid_json", cause: error },
      );
    }
  }

  /** JSON form: the gateway response plus `isError` and `text`. */
  toJSON(): ToolCallResponse & { isError: boolean; text: string } {
    return {
      tool: this.tool,
      latencyMs: this.latencyMs,
      result: this.result,
      isError: this.isError,
      text: this.text,
    };
  }
}
