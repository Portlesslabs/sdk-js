/**
 * `portless.tools`: list tools, and call them through the gateway.
 */

import { ToolExecutionError, ValidationError } from "../errors";
import type { HttpClient } from "../http";
import { ToolCall } from "../tool-call";
import { type ParsedToolName, parseToolName } from "../tool-name";
import type {
  CallOptions,
  ListToolsOptions,
  RequestOptions,
  Tool,
  ToolCallResponse,
} from "../types";
import {
  checkAgent,
  checkRequestOptions,
  checkTimeout,
  expectArray,
  expectObject,
  isObject,
} from "./shared";

/** Tools exposed through the gateway. */
export class ToolsResource {
  readonly #http: HttpClient;

  constructor(http: HttpClient) {
    this.#http = http;
  }

  /**
   * Lists tools. `{ enabled: true }` asks the gateway for enabled tools only;
   * `{ enabled: false }` returns only disabled tools. Retried on transient failures.
   */
  async list(options: ListToolsOptions & RequestOptions = {}): Promise<Tool[]> {
    checkRequestOptions(options);
    if (options.enabled !== undefined && typeof options.enabled !== "boolean") {
      throw new ValidationError("enabled must be a boolean.", { code: "invalid_option" });
    }
    const payload = await this.#http.request<unknown>({
      method: "GET",
      path: "/api/v1/tools",
      ...(options.enabled === true ? { query: { enabled: "true" } } : {}),
      signal: options.signal,
      timeoutMs: options.timeoutMs,
    });
    const tools = expectArray<Tool>(payload, "tools", "GET /api/v1/tools");
    return options.enabled === false ? tools.filter((tool) => tool.enabled === false) : tools;
  }

  /**
   * Calls a tool through the gateway. A tool that ran but failed resolves normally with
   * `isError: true`; use {@link ToolsResource.run} to throw instead.
   *
   * Not retried unless `options.retry` is `true`, because tool calls may have side effects.
   *
   * @param tool - `"namespace.tool"` or `"namespace__tool"`.
   * @param args - Tool arguments (a JSON object).
   */
  async call(
    tool: string,
    args?: Record<string, unknown>,
    options: CallOptions = {},
  ): Promise<ToolCall> {
    let parsed: ParsedToolName;
    try {
      parsed = parseToolName(tool);
    } catch (error) {
      // The message quotes the input; make sure a key pasted by mistake never ends up in it.
      const { message, code } = error as ValidationError;
      throw new ValidationError(this.#http.redact(message), { code });
    }
    if (args !== undefined && !isObject(args)) {
      throw new ValidationError("Tool arguments must be a plain JSON object.", {
        code: "invalid_arguments",
      });
    }
    if (typeof options !== "object" || options === null) {
      throw new ValidationError("Options must be an object.", { code: "invalid_option" });
    }
    checkAgent(options.agent, "agent");
    if (options.timeoutMs !== undefined) checkTimeout(options.timeoutMs, "timeoutMs");

    const body: { tool: string; arguments?: Record<string, unknown>; agent?: string } = {
      tool: parsed.qualified,
    };
    if (args !== undefined) body.arguments = args;
    if (options.agent !== undefined) body.agent = options.agent;

    const payload = await this.#http.request<unknown>({
      method: "POST",
      path: "/api/v1/tools/call",
      body,
      agent: options.agent,
      signal: options.signal,
      timeoutMs: options.timeoutMs,
      retry: options.retry === true,
    });
    const response = expectObject<ToolCallResponse>(payload, "POST /api/v1/tools/call");
    expectObject(response.result, "POST /api/v1/tools/call (result)");
    return new ToolCall(response);
  }

  /**
   * Like {@link ToolsResource.call}, but throws {@link ToolExecutionError} when the tool
   * returns `isError: true`. The call is available as `error.toolCall`.
   */
  async run(
    tool: string,
    args?: Record<string, unknown>,
    options?: CallOptions,
  ): Promise<ToolCall> {
    const call = await this.call(tool, args, options);
    if (call.isError) {
      const detail = call.text.trim();
      const summary = detail.length > 300 ? `${detail.slice(0, 300)}…` : detail;
      throw new ToolExecutionError(
        `Tool ${call.tool} returned an error${summary ? `: ${this.#http.redact(summary)}` : "."}`,
        { code: "tool_error", toolCall: call },
      );
    }
    return call;
  }
}
