import {
  AuthenticationError,
  type CallOptions,
  type CallToolResult,
  ConnectionError,
  type ContentBlock,
  type McpClientConfig,
  type Me,
  NotFoundError,
  PermissionError,
  Portless,
  PortlessError,
  type PortlessOptions,
  type Server,
  ServerError,
  type ServerStatus,
  type SyncResult,
  TimeoutError,
  type Tool,
  type ToolCall,
  ToolExecutionError,
  type Transport,
  UpstreamError,
  ValidationError,
} from "@portlesslabs/sdk";
import { describe, expectTypeOf, it } from "vitest";

declare const portless: Portless;

describe("public API types", () => {
  it("constructor options", () => {
    expectTypeOf(Portless).constructorParameters.toEqualTypeOf<[options?: PortlessOptions]>();
    expectTypeOf<PortlessOptions>().toEqualTypeOf<{
      apiKey?: string;
      baseUrl?: string;
      agent?: string;
      timeoutMs?: number;
      maxRetries?: number;
      fetch?: (input: string, init?: RequestInit) => Promise<Response>;
      headers?: Record<string, string>;
    }>();
    // The platform fetch is accepted as a custom fetch.
    expectTypeOf(fetch).toExtend<NonNullable<PortlessOptions["fetch"]>>();
  });

  it("method return types", () => {
    expectTypeOf(portless.me()).toEqualTypeOf<Promise<Me>>();
    expectTypeOf(portless.servers.list()).toEqualTypeOf<Promise<Server[]>>();
    expectTypeOf(portless.servers.sync("id")).toEqualTypeOf<Promise<SyncResult>>();
    expectTypeOf(portless.tools.list()).toEqualTypeOf<Promise<Tool[]>>();
    expectTypeOf(portless.tools.list({ enabled: true })).toEqualTypeOf<Promise<Tool[]>>();
    expectTypeOf(portless.tools.call("a.b")).toEqualTypeOf<Promise<ToolCall>>();
    expectTypeOf(portless.tools.call("a.b", { x: 1 }, { agent: "x", retry: true })).toEqualTypeOf<
      Promise<ToolCall>
    >();
    expectTypeOf(portless.tools.run("a.b")).toEqualTypeOf<Promise<ToolCall>>();
    expectTypeOf(portless.mcp.url).toEqualTypeOf<string>();
    expectTypeOf(portless.mcp.config()).toEqualTypeOf<McpClientConfig>();
    expectTypeOf(portless.mcp.config)
      .parameter(0)
      .toEqualTypeOf<{ name?: string; agent?: string } | undefined>();
  });

  it("CallOptions", () => {
    expectTypeOf<CallOptions>().toEqualTypeOf<{
      agent?: string;
      signal?: AbortSignal;
      timeoutMs?: number;
      retry?: boolean;
    }>();
  });

  it("ToolCall", () => {
    expectTypeOf<ToolCall["tool"]>().toEqualTypeOf<string>();
    expectTypeOf<ToolCall["latencyMs"]>().toEqualTypeOf<number>();
    expectTypeOf<ToolCall["result"]>().toEqualTypeOf<CallToolResult>();
    expectTypeOf<ToolCall["isError"]>().toEqualTypeOf<boolean>();
    expectTypeOf<ToolCall["text"]>().toEqualTypeOf<string>();
    expectTypeOf<ToolCall["json"]>().returns.toEqualTypeOf<unknown>();
    const call = {} as ToolCall;
    expectTypeOf(call.json<{ n: number }>()).toEqualTypeOf<{ n: number }>();
  });

  it("API types match the contract", () => {
    expectTypeOf<Transport>().toEqualTypeOf<"http" | "sse" | "stdio">();
    expectTypeOf<ServerStatus>().toEqualTypeOf<"healthy" | "degraded" | "offline">();
    expectTypeOf<Me>().toEqualTypeOf<{
      workspace: string;
      key: { id: string; name: string };
      agentId: string | null;
    }>();
    expectTypeOf<SyncResult>().toEqualTypeOf<{
      server: string;
      added: string[];
      updated: string[];
      missing: string[];
    }>();
    expectTypeOf<Server["transport"]>().toEqualTypeOf<Transport>();
    expectTypeOf<Server["credentialHeaders"]>().toEqualTypeOf<string[]>();
    expectTypeOf<Tool["server"]["status"]>().toEqualTypeOf<ServerStatus>();
    expectTypeOf<CallToolResult["content"]>().toEqualTypeOf<ContentBlock[]>();
    expectTypeOf<CallToolResult["isError"]>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<ContentBlock["type"]>().toEqualTypeOf<string>();
  });

  it("error hierarchy", () => {
    for (const E of [
      AuthenticationError,
      PermissionError,
      NotFoundError,
      ValidationError,
      UpstreamError,
      ServerError,
      ConnectionError,
      TimeoutError,
      ToolExecutionError,
    ]) {
      expectTypeOf(E.prototype).toExtend<PortlessError>();
    }
    expectTypeOf(PortlessError.prototype).toExtend<Error>();
    expectTypeOf<PortlessError["code"]>().toEqualTypeOf<string>();
    expectTypeOf<PortlessError["status"]>().toEqualTypeOf<number | undefined>();
    expectTypeOf<PortlessError["requestId"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<ToolExecutionError["toolCall"]>().toEqualTypeOf<ToolCall>();
  });

  it("no any leaks", () => {
    expectTypeOf(portless.me()).resolves.not.toBeAny();
    expectTypeOf(portless.tools.list()).resolves.items.not.toBeAny();
    expectTypeOf<Server>().not.toBeAny();
    expectTypeOf<ToolCall["result"]["structuredContent"]>().not.toBeAny();
    expectTypeOf<ContentBlock>().not.toBeAny();
    expectTypeOf(({} as ToolCall).json()).not.toBeAny();
    expectTypeOf<PortlessError["cause"]>().not.toBeAny();
  });
});
