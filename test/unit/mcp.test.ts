import { describe, expect, it } from "vitest";
import { Portless, ValidationError } from "../../src/index";
import { TEST_KEY } from "../fixtures/responses";

const make = (agent?: string) =>
  new Portless({ apiKey: TEST_KEY, baseUrl: "https://gw.test/", ...(agent ? { agent } : {}) });

describe("mcp helper", () => {
  it("url points at the Streamable HTTP endpoint", () => {
    expect(make().mcp.url).toBe("https://gw.test/api/v1/mcp");
  });

  it("config() default shape", () => {
    expect(make().mcp.config()).toEqual({
      mcpServers: {
        portless: {
          url: "https://gw.test/api/v1/mcp",
          headers: { Authorization: `Bearer ${TEST_KEY}` },
        },
      },
    });
  });

  it("config() with name and agent", () => {
    expect(make().mcp.config({ name: "work", agent: "cursor" })).toEqual({
      mcpServers: {
        work: {
          url: "https://gw.test/api/v1/mcp",
          headers: { Authorization: `Bearer ${TEST_KEY}`, "X-Portless-Agent": "cursor" },
        },
      },
    });
  });

  it("agent is optional and defaults to the client agent", () => {
    const config = make("default-bot").mcp.config();
    expect(config.mcpServers.portless?.headers["X-Portless-Agent"]).toBe("default-bot");
    const override = make("default-bot").mcp.config({ agent: "claude" });
    expect(override.mcpServers.portless?.headers["X-Portless-Agent"]).toBe("claude");
    expect(make().mcp.config().mcpServers.portless?.headers).not.toHaveProperty("X-Portless-Agent");
  });

  it("validates name and agent", () => {
    expect(() => make().mcp.config({ name: "" })).toThrow(ValidationError);
    expect(() => make().mcp.config({ agent: "a\nb" })).toThrow(ValidationError);
  });

  it("is JSON-serialisable for writing config files", () => {
    const text = JSON.stringify(make().mcp.config(), null, 2);
    expect(JSON.parse(text)).toEqual(make().mcp.config());
  });
});
