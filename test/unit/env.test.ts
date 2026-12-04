import { afterEach, describe, expect, it, vi } from "vitest";
import { readEnv } from "../../src/env";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("readEnv", () => {
  it("reads and trims process.env", () => {
    vi.stubEnv("PORTLESS_TEST_VAR", "  value\n");
    expect(readEnv("PORTLESS_TEST_VAR")).toBe("value");
  });

  it("treats empty values as unset", () => {
    vi.stubEnv("PORTLESS_TEST_VAR", "   ");
    expect(readEnv("PORTLESS_TEST_VAR")).toBeUndefined();
    expect(readEnv("PORTLESS_DEFINITELY_UNSET")).toBeUndefined();
  });

  it("returns undefined when process is undefined", () => {
    vi.stubGlobal("process", undefined);
    expect(readEnv("PATH")).toBeUndefined();
  });

  it("returns undefined when process.env is missing", () => {
    vi.stubGlobal("process", {});
    expect(readEnv("PATH")).toBeUndefined();
  });

  it("falls back to Deno.env", () => {
    vi.stubGlobal("process", undefined);
    vi.stubGlobal("Deno", {
      env: { get: (name: string) => (name === "X" ? "deno-value" : undefined) },
    });
    expect(readEnv("X")).toBe("deno-value");
  });

  it("swallows permission errors (Deno without --allow-env)", () => {
    vi.stubGlobal("process", undefined);
    vi.stubGlobal("Deno", {
      env: {
        get: () => {
          throw new Error("PermissionDenied");
        },
      },
    });
    expect(readEnv("X")).toBeUndefined();
  });
});
