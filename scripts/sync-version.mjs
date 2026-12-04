// Writes src/version.ts from package.json, so the X-Portless-Client header
// always matches the published version.
import { readFileSync, writeFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const target = new URL("../src/version.ts", import.meta.url);
const next =
  "/** The SDK version. Generated from package.json by scripts/sync-version.mjs; do not edit. */\n" +
  `export const VERSION = "${pkg.version}";\n`;
let current = "";
try {
  current = readFileSync(target, "utf8");
} catch {}
if (current !== next) writeFileSync(target, next);
