// Extracts every ```ts / ```typescript block from README.md into .readme-snippets/ so that
// `tsc -p tsconfig.readme.json` can typecheck them. Blocks tagged ```ts nocheck are skipped.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const outDir = new URL("../.readme-snippets/", import.meta.url);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const fence = /^```(ts|typescript)([^\n]*)\n([\s\S]*?)^```/gm;
let count = 0;
for (const match of readme.matchAll(fence)) {
  if (match[2].includes("nocheck")) continue;
  count++;
  const line = readme.slice(0, match.index).split("\n").length;
  const body = match[3];
  // Snippets that use `portless` without creating it get a declared client,
  // as the README text implies.
  const preamble =
    /\bconst portless\b/.test(body) || !/\bportless\./.test(body)
      ? ""
      : 'import type { Portless as __Portless } from "@portlesslabs/sdk";\ndeclare const portless: __Portless;\n';
  writeFileSync(
    new URL(`snippet-${String(count).padStart(2, "0")}.ts`, outDir),
    `// README.md line ${line}\n${preamble}${body}\nexport {};\n`,
  );
}
if (count === 0) {
  console.error("No TypeScript snippets found in README.md");
  process.exit(1);
}
console.log(`Extracted ${count} README snippets to .readme-snippets/`);
