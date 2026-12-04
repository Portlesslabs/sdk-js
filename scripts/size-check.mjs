// Fails when the gzipped ESM bundle grows past the budget.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const BUDGET_BYTES = 10 * 1024;
for (const file of ["dist/index.js", "dist/index.cjs"]) {
  const size = gzipSync(readFileSync(file), { level: 9 }).length;
  const ok = size <= BUDGET_BYTES;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${file}: ${(size / 1024).toFixed(2)} KB gzipped (budget ${BUDGET_BYTES / 1024} KB)`,
  );
  if (!ok) process.exitCode = 1;
}
