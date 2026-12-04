# Contributing to @portlesslabs/sdk

Thanks for helping! This SDK is small on purpose: it's a typed, dependency-free client for the Portless gateway's HTTP API.

## Setup

```sh
pnpm install          # Node.js 18+ and pnpm 9
pnpm build            # tsup -> dist/ (ESM + CJS + .d.ts)
```

## Checks (run all before opening a PR)

| Command               | What it does                                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`           | Biome lint + format check (`pnpm format` fixes)                                                                                          |
| `pnpm typecheck`      | `tsc` over src/tests/examples, `src/` again **without Node types** (proves runtime-agnosticism), and every TypeScript block in README.md |
| `pnpm test`           | Vitest: unit, contract and type tests, with v8 coverage (≥ 90% lines enforced)                                                           |
| `pnpm examples:check` | builds, then runs every file in `examples/` against the fake gateway                                                                     |
| `pnpm check:package`  | `publint` + `attw --pack` on the packed tarball                                                                                          |
| `pnpm smoke`          | imports the built package via ESM `import` and CJS `require`                                                                             |
| `pnpm size`           | gzipped bundle budget                                                                                                                    |

## Tests

- `test/unit/`: mocked `fetch`, no network. Use `test/fixtures/mock-fetch.ts`.
- `test/contract/`: the real SDK over real HTTP against `test/fixtures/fake-gateway.ts`, an in-process server implementing the whole `/api/v1` contract. **If you change behaviour that touches the wire, update the fake gateway and add a contract test.**
- `test/types/`: `expectTypeOf` checks on the public surface (run by `vitest --typecheck`).
- `test/e2e/`: the live gateway. Skipped unless `PORTLESS_E2E_API_KEY` is set (optional: `PORTLESS_E2E_BASE_URL`, `PORTLESS_E2E_TOOL` naming a **read-only** tool, `PORTLESS_E2E_TOOL_ARGS` as JSON). Run with `pnpm test:e2e`.

> Local note: v8 coverage can't match files when the checkout path contains glob characters such as `[` or `]`. Clone into a path without them if the coverage report is empty.

## Rules

- **Zero runtime dependencies.** `dependencies` stays empty.
- **No `node:` imports, no `console`, no `process` outside `src/env.ts`** in `src/`. Biome and a unit test both enforce this.
- **Never leak the API key** in messages, `toString()`, `toJSON()` or inspect output. Add a case to the leak test in `test/unit/errors.test.ts` when you add a new error path.
- Types in `src/types.ts` are hand-written to match the API contract exactly, with TSDoc on every export.
- Don't retry non-idempotent requests by default.

## Releasing

We use [Changesets](https://github.com/changesets/changesets):

1. `pnpm changeset`: describe your change and pick patch/minor/major. Commit the generated file with your PR.
2. After a merge to `main`, the release workflow opens a "Version Packages" PR that bumps the version, updates `CHANGELOG.md` and syncs `src/version.ts`.
3. Merging that PR publishes to npm **with provenance** from GitHub Actions. Nobody publishes from a laptop.
