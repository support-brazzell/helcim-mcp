# helcim-mcp Review — Fix Plan for DeepSeek V4 Flash

**Reviewer:** Marcus (GLM-5.2)
**Date:** 2026-08-19
**Repo:** /root/helcim-mcp (github.com/tejasghalsasi/helcim-mcp, v0.1.0)

This file lists every issue found during the adversarial review, ranked by
severity. Each item has a concrete fix. Work through them in order. After all
fixes, run `pnpm build && pnpm test && pnpm typecheck && pnpm format:check &&
node scripts/smoke.mjs` and commit with `fix:` prefixes.

---

## BUG-1 (HIGH): Error subclass `.name` is wrong — all show "HelcimError"

**File:** `packages/core/src/errors.ts` line 92

**Problem:** The base `HelcimError` constructor hardcodes `this.name =
'HelcimError'`. Every subclass (HelcimApiError, HelcimNetworkError,
HelcimParseError, HelcimConfigError, HelcimSafetyError, HelcimBusinessError)
inherits this, so `err.name` is always `'HelcimError'` except
HelcimRateLimitError which overrides it in its own constructor (line 127).

**Impact:** The MCP server's `toErrorResult()` (packages/mcp/src/index.ts
line 144) outputs `{ error: err.name }` to the LLM. An agent receiving an API
error, network error, or parse error always sees `error: "HelcimError"`
instead of the specific subclass name. This makes programmatic error
handling by MCP clients unreliable.

**Fix:** In `packages/core/src/errors.ts`, change the base constructor to
use `this.name = new.target.name` instead of the hardcoded string:

```typescript
constructor(message: string, opts: HelcimErrorOptions) {
  super(message);
  this.name = new.target.name;  // was: this.name = 'HelcimError';
  ...
}
```

Remove the `this.name = 'HelcimRateLimitError'` override in
HelcimRateLimitError's constructor (line 127) since `new.target.name`
handles it automatically.

**Test update:** The existing test at `errors.test.ts` line 106 asserts
`err.name` is `'HelcimError'` — update it to expect `'HelcimApiError'`.
Add assertions for each subclass's `.name`.

---

## BUG-2 (MEDIUM): Webhook verifier accepts future timestamps (replay vector)

**File:** `packages/webhooks/src/index.ts` lines 90-97

**Problem:** The replay protection only checks `ageMs > maxAge`. If an
attacker provides a timestamp far in the future, `ageMs` is negative, so
the check passes. An attacker who captures a valid webhook payload and
signature could replay it indefinitely by bumping the timestamp header
and recomputing the signature (if they have the verifier token) or by
replaying the exact headers (the timestamp is part of the signed content,
so they can't change it without breaking the signature — but the current
code doesn't reject future timestamps at all, which is a defense-in-depth
gap).

**Actually:** Since the timestamp IS part of the signed content, an
attacker cannot change the timestamp without invalidating the signature.
So this is a defense-in-depth issue, not a direct exploit. But it's still
wrong — future timestamps should be rejected as malformed.

**Fix:** After the `ageMs > maxAge` check, add a future-timestamp rejection:

```typescript
if (ageMs > maxAge) {
  throw new HelcimWebhookError(..., 'REPLAY_REJECTED');
}
// NEW: reject timestamps too far in the future (clock skew tolerance: 5 min)
if (ageMs < -maxAge) {
  throw new HelcimWebhookError(
    `Webhook timestamp is too far in the future (${Math.round(-ageMs / 1000)}s ahead). Rejecting to prevent replay.`,
    'REPLAY_REJECTED',
  );
}
```

**Test:** Add a test case in `webhooks/src/index.test.ts` that sets the
system clock BEFORE the vector timestamp (simulating a future timestamp)
and asserts `REPLAY_REJECTED`.

---

## BUG-3 (MEDIUM): Dockerfile missing `.npmrc` copy — Docker build fails

**File:** `Dockerfile` line 13

**Problem:** The Dockerfile doesn't `COPY .npmrc ./`. The `.npmrc` contains
`node-linker=hoisted` which is needed for pnpm to create the flat
node_modules layout the runtime stage expects. Without it, pnpm uses its
default (symlinked) linker, and the `COPY --from=build /app/node_modules
./node_modules` in the runtime stage copies a symlink forest that doesn't
resolve correctly.

**Fix:** Add `.npmrc` to the COPY line in the Dockerfile:

```dockerfile
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
```

Also add a `pnpm rebuild esbuild` after `pnpm install` in the build stage
(not strictly needed since esbuild is dev-only, but it suppresses the
warning).

---

## BUG-4 (MEDIUM): MCP `bin` entry missing shebang — `npx helcim-mcp` fails

**File:** `packages/mcp/src/index.ts` line 1, `packages/mcp/package.json` line 9

**Problem:** The `bin` field points to `./dist/index.js` but the file has
no `#!/usr/bin/env node` shebang. When npm/npx tries to execute it
directly, the OS returns `exec format error`.

**Fix:** Add a shebang as the very first line of `packages/mcp/src/index.ts`:

```typescript
#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
```

TypeScript preserves shebangs in output. Verify with `head -1
packages/mcp/dist/index.js` after build.

---

## BUG-5 (LOW): Missing per-package README.md files

**File:** All `packages/*/package.json` — `"files": ["dist", "README.md"]`

**Problem:** Each package's `files` field includes `README.md` but no
README.md exists in any package directory. `npm pack` would include a
non-existent file (which it silently skips, so this is cosmetic, not a
failure). But it's unprofessional if someone inspects the tarball.

**Fix:** Create a minimal `README.md` in each package directory
(`packages/core/README.md`, `packages/mcp/README.md`,
`packages/webhooks/README.md`, `packages/fixtures/README.md`). Each should
be a 1-paragraph description with a link to the root README.

---

## BUG-6 (LOW): `redact()` over-redacts 10-digit numeric IDs as F6L4

**File:** `packages/core/src/redact.ts` line 17

**Problem:** `F6L4_RE = /\b\d{10}\b/g` matches any 10-digit number, not
just card F6L4 values. Any 10-digit numeric ID (phone numbers without
dashes, transaction IDs, etc.) gets replaced with `<redacted-card-f6l4>`.

**Impact:** Log readability — legitimate 10-digit IDs are replaced with
misleading redaction placeholders. Not a security issue (over-redaction is
safe), but a diagnostics quality issue.

**Fix:** This is a documented tradeoff (the test at `redact.test.ts` line
56 explicitly tests it). If you want to fix it, the F6L4 regex needs
context awareness — only redact when preceded by `cardF6L4` or similar
field names. For now, add a comment in the code documenting the tradeoff
and leave the behavior as-is. If you do fix it, update the test.

---

## BUG-7 (LOW): `HelcimBusinessError` and `HelcimSafetyError` are exported but never thrown

**File:** `packages/core/src/errors.ts` lines 115, 142

**Problem:** `HelcimBusinessError` is documented as the error thrown when
HTTP 200 has errors in the body with `strictSuccess`, but the actual code
in `http.ts` line 234 throws `HelcimApiError` instead.
`HelcimSafetyError` was meant for the write-safety gate but the
`assertWritesEnabled` method was removed during development.

**Impact:** No runtime impact — the errors are exported but unused. But
it's misleading: a senior payments engineer reading the code would expect
`HelcimBusinessError` to be thrown by the strictSuccess path.

**Fix:** Either:
(a) Change `http.ts` line 234 to throw `HelcimBusinessError` instead of
`HelcimApiError` for the strictSuccess path, OR
(b) Remove both `HelcimBusinessError` and `HelcimSafetyError` from the
exports and source if they're not going to be used.

Option (a) is better — it makes the error type semantically meaningful.

---

## BUG-8 (LOW): `rawBody` accepted in `HelcimErrorOptions` but never stored

**File:** `packages/core/src/errors.ts` lines 71, 90-101

**Problem:** `HelcimErrorOptions` has a `rawBody?: string` field, and
callers in `http.ts` pass it, but the `HelcimError` constructor never
assigns it to an instance property. The value is silently discarded.

**Impact:** No runtime impact — the rawBody is redacted before being
passed, and the error message already contains the formatted errors. But
it's a dead code path that could confuse contributors.

**Fix:** Either store `rawBody` as a readonly property on `HelcimError`
(useful for debugging), or remove it from `HelcimErrorOptions` and stop
passing it from `http.ts`. Storing it is more useful — add:

```typescript
readonly rawBody?: string;
// in constructor:
this.rawBody = opts.rawBody;
```

---

## BUG-9 (LOW): `ClientContext` type exported from tools.ts but never used

**File:** `packages/mcp/src/tools.ts` line 295

**Problem:** `export type ClientContext = { client: HelcimClient };` is
exported but never imported or used anywhere in the codebase. Dead code.

**Fix:** Remove the `ClientContext` type and the `HelcimClient` import
from `tools.ts` (it's only used for the dead type).

---

## BUG-10 (LOW): CI `audit` and `package` jobs don't rebuild esbuild

**File:** `.github/workflows/ci.yml`

**Problem:** The `audit` and `package` jobs run `pnpm install` but don't
run `pnpm rebuild esbuild`. The `audit` job only runs `pnpm audit` so it
doesn't need esbuild. But the `package` job runs `pnpm build` which only
needs `tsc` — also fine. So this is a non-issue, but the `[ERR_PNPM_IGNORED_BUILDS]`
warning in CI logs is noisy.

**Fix:** Add `pnpm rebuild esbuild` to the `package` job after install
(or add `--ignore-scripts` to install to suppress the warning).

---

## BUG-11 (LOW): Webhook test imports fixtures from source path, not package

**File:** `packages/webhooks/src/index.test.ts` line 4

**Problem:** `import { webhookTestVector } from '../../fixtures/src/index.js';`
imports directly from the fixtures package source, not from the built dist
or the package name. This works because vitest resolves the TypeScript
source, but it creates a hidden dependency: the webhooks package tests
break if the fixtures package source moves, even though the webhooks
package.json doesn't declare a dependency on fixtures.

**Fix:** Add `@helcim-mcp/fixtures` as a devDependency in
`packages/webhooks/package.json` and change the import to:

```typescript
import { webhookTestVector } from '@helcim-mcp/fixtures';
```

---

## BUG-12 (INFO): README doesn't mention `npx` or Docker in quickstart

**File:** `README.md`

**Problem:** The original goal mentioned `npx execution` and `Docker` as
packaging targets. The README quickstart only shows `git clone + pnpm
build + node` and the MCP client config. Docker is mentioned in the
Dockerfile comments and `docker:build` script but not in the README.

**Fix:** Add a "Docker" subsection to the README quickstart:

```bash
docker build -t helcim-mcp .
docker run --rm -e HELCIM_API_TOKEN=your_token helcim-mcp
```

And add an `npx` note once the shebang is fixed (BUG-4).

---

## BUG-13 (INFO): `docs/api-matrix.md` not linked from README

**File:** `README.md`

**Problem:** `docs/api-matrix.md` exists but is not linked from the
README. The README links to `docs/environment.md` and
`docs/troubleshooting.md` but not the API matrix.

**Fix:** Add a link in the README under a "Supported tools" or
"Reference" section.

---

## Summary

| #   | Severity | File                 | Issue                                              |
| --- | -------- | -------------------- | -------------------------------------------------- |
| 1   | HIGH     | errors.ts            | Error subclass .name always "HelcimError"          |
| 2   | MEDIUM   | webhooks/index.ts    | Future timestamps not rejected                     |
| 3   | MEDIUM   | Dockerfile           | Missing .npmrc copy                                |
| 4   | MEDIUM   | mcp/src/index.ts     | Missing shebang for bin entry                      |
| 5   | LOW      | packages/*/README.md | Missing per-package READMEs                        |
| 6   | LOW      | redact.ts            | F6L4 over-redacts 10-digit IDs (documented)        |
| 7   | LOW      | errors.ts            | HelcimBusinessError/HelcimSafetyError never thrown |
| 8   | LOW      | errors.ts            | rawBody accepted but never stored                  |
| 9   | LOW      | mcp/tools.ts         | Dead ClientContext type                            |
| 10  | LOW      | ci.yml               | CI audit/package jobs don't rebuild esbuild        |
| 11  | LOW      | webhooks test        | Imports fixtures from source path                  |
| 12  | INFO     | README.md            | No Docker/npx quickstart                           |
| 13  | INFO     | README.md            | api-matrix.md not linked                           |

**Total: 4 real bugs (1 high, 2 medium, 1 medium), 7 low issues, 2 info items.**

Priority: Fix BUG-1 through BUG-4 first (they affect correctness and
Docker/npx usability). Then BUG-5 through BUG-11 (polish). Then BUG-12
and BUG-13 (docs).
