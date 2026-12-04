import { describe, expect, it } from "vitest";
import {
  type CallToolResult,
  Portless,
  PortlessError,
  ToolCall,
  ToolExecutionError,
} from "../../src/index";
import { json, mockFetch } from "../fixtures/mock-fetch";
import { failedCall, TEST_KEY, toolCall } from "../fixtures/responses";

const make = (result: CallToolResult) => new ToolCall({ tool: "ns.t", latencyMs: 1, result });

describe("ToolCall", () => {
  it("exposes tool, latency and raw result", () => {
    const call = new ToolCall(toolCall);
    expect(call.tool).toBe("github.get_issue");
    expect(call.latencyMs).toBe(42);
    expect(call.result).toBe(toolCall.result);
    expect(call.isError).toBe(false);
  });

  it("text joins only text parts with newlines", () => {
    expect(new ToolCall(toolCall).text).toBe('{"number":1,"title":"Bug"}\nsecond part');
    expect(make({ content: [] }).text).toBe("");
    expect(
      make({
        content: [
          { type: "resource", resource: { uri: "file:///a", text: "not included" } },
          { type: "resource_link", uri: "file:///b" },
          { type: "audio", data: "x", mimeType: "audio/wav" },
          { type: "future_type", text: "not text type" },
          { type: "text", text: "only" },
        ],
      }).text,
    ).toBe("only");
  });

  it("tolerates a malformed content field", () => {
    expect(make({} as CallToolResult).text).toBe("");
    expect(
      make({ content: [null, { type: "text", text: 5 }] } as unknown as CallToolResult).text,
    ).toBe("");
  });

  it("isError reflects result.isError === true only", () => {
    expect(new ToolCall(failedCall).isError).toBe(true);
    expect(make({ content: [], isError: false }).isError).toBe(false);
    expect(make({ content: [] }).isError).toBe(false);
  });

  it("json() prefers structuredContent", () => {
    const call = new ToolCall(toolCall);
    expect(call.json<{ number: number }>()).toEqual({ number: 1, title: "Bug" });
    expect(call.json()).toBe(toolCall.result.structuredContent);
  });

  it("json() falls back to parsing text", () => {
    expect(make({ content: [{ type: "text", text: '{"a":[1,2]}' }] }).json()).toEqual({
      a: [1, 2],
    });
    expect(make({ content: [{ type: "text", text: "42" }] }).json<number>()).toBe(42);
  });

  it("json() throws invalid_json for non-JSON text", () => {
    const call = make({ content: [{ type: "text", text: "hello" }] });
    expect(() => call.json()).toThrow(PortlessError);
    expect(() => call.json()).toThrow(/not valid JSON/);
    try {
      call.json();
    } catch (error) {
      expect((error as PortlessError).code).toBe("invalid_json");
      expect((error as PortlessError).cause).toBeInstanceOf(SyntaxError);
    }
  });

  it("toJSON includes derived fields", () => {
    expect(JSON.parse(JSON.stringify(new ToolCall(failedCall)))).toEqual({
      ...failedCall,
      isError: true,
      text: "Issue not found",
    });
  });
});

describe("tools.call vs tools.run", () => {
  const client = (body: unknown) =>
    new Portless({ apiKey: TEST_KEY, fetch: mockFetch(json(body)).fetch });

  it("call() resolves even when the tool failed", async () => {
    const call = await client(failedCall).tools.call("github.get_issue");
    expect(call).toBeInstanceOf(ToolCall);
    expect(call.isError).toBe(true);
  });

  it("run() resolves for successful calls", async () => {
    const call = await client(toolCall).tools.run("github.get_issue", { n: 1 });
    expect(call.json()).toEqual({ number: 1, title: "Bug" });
  });

  it("run() throws ToolExecutionError with the call attached", async () => {
    const error = (await client(failedCall)
      .tools.run("github.get_issue")
      .catch((e: unknown) => e)) as ToolExecutionError;
    expect(error).toBeInstanceOf(ToolExecutionError);
    expect(error).toBeInstanceOf(PortlessError);
    expect(error.code).toBe("tool_error");
    expect(error.status).toBeUndefined();
    expect(error.message).toBe("Tool github.get_issue returned an error: Issue not found");
    expect(error.toolCall).toBeInstanceOf(ToolCall);
    expect(error.toolCall.result).toEqual(failedCall.result);
  });

  it("run() message handles empty and long error text", async () => {
    const empty = { ...failedCall, result: { content: [], isError: true } };
    await expect(client(empty).tools.run("a.b")).rejects.toThrow(
      "Tool github.get_issue returned an error.",
    );
    const long = {
      ...failedCall,
      result: { content: [{ type: "text", text: "x".repeat(500) }], isError: true },
    };
    const error = (await client(long)
      .tools.run("a.b")
      .catch((e: unknown) => e)) as Error;
    expect(error.message.length).toBeLessThan(400);
    expect(error.message.endsWith("…")).toBe(true);
  });
});
