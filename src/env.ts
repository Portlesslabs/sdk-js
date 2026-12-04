/**
 * Environment variable lookup that is safe on every runtime.
 *
 * Works on Node.js, Bun and Deno; returns `undefined` in browsers and Workers.
 */

interface EnvGlobals {
  process?: { env?: Record<string, string | undefined> };
  Deno?: { env?: { get?: (name: string) => string | undefined } };
}

/**
 * Reads an environment variable on any runtime. Returns `undefined` when the runtime has no
 * environment (browsers, Workers), when access is denied (Deno without `--allow-env`), or when
 * the value is empty.
 */
export function readEnv(name: string): string | undefined {
  const g = globalThis as EnvGlobals;
  let value: string | undefined;
  try {
    value = g.process?.env?.[name];
    if (value === undefined && typeof g.Deno?.env?.get === "function") {
      value = g.Deno.env.get(name);
    }
  } catch {
    return undefined;
  }
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}
