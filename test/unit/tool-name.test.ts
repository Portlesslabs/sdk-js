import { describe, expect, it } from "vitest";
import { parseToolName, ValidationError } from "../../src/index";

describe("parseToolName", () => {
  it.each([
    ["github.get_issue", "github", "get_issue"],
    ["github__get_issue", "github", "get_issue"],
    ["my-ns.tool", "my-ns", "tool"],
    ["my_ns__tool", "my_ns", "tool"],
    ["ns.tool.with.dots", "ns", "tool.with.dots"],
    ["ns__tool__x", "ns", "tool__x"],
    ["ns__tool.v2", "ns", "tool.v2"],
    ["ns.tool__v2", "ns", "tool__v2"],
    ["a.b", "a", "b"],
  ])("parses %s", (input, namespace, name) => {
    expect(parseToolName(input)).toEqual({ namespace, name, qualified: `${namespace}.${name}` });
  });

  it.each([
    "",
    "github",
    "get_issue",
    ".get_issue",
    "github.",
    "__get_issue",
    "github__",
    "git hub.get",
    "github.get issue",
    " github.get",
    "github.get\n",
  ])("rejects %j", (input) => {
    expect(() => parseToolName(input)).toThrow(ValidationError);
    try {
      parseToolName(input);
    } catch (error) {
      expect((error as ValidationError).code).toBe("invalid_tool_name");
      expect((error as ValidationError).status).toBeUndefined();
    }
  });

  it.each([undefined, null, 42, {}])("rejects non-string %j", (input) => {
    expect(() => parseToolName(input)).toThrow(/must be a string/);
  });
});
