# Release checklist for helcim-mcp

This document describes how to cut a release.

## Versioning

This project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

- **Major** — breaking changes (e.g. removing a tool, changing the safety model).
- **Minor** — new features (e.g. adding a read tool, adding a transport).
- **Patch** — bug fixes, docs, tests.

## Process

1. **Update `CHANGELOG.md`** — move items from `[Unreleased]` to a new
   versioned section.
2. **Bump versions** in all `package.json` files (root + `packages/*`).
   Keep them in sync.
3. **Build and test**:
   ```bash
   pnpm build
   pnpm test
   pnpm typecheck
   pnpm lint
   pnpm smoke
   ```
4. **Tag the release**:
   ```bash
   git tag v0.1.0
   git push origin main --tags
   ```
5. **Publish to npm** (if desired):
   ```bash
   pnpm -r publish --access public
   ```
   Each package publishes under its own name (`@helcim-mcp/core`,
   `@helcim-mcp/server`, `@helcim-mcp/webhooks`, `@helcim-mcp/fixtures`).

## Safety gate

Before any release, confirm:

- [ ] The MCP server exposes **only** read-only tools (run `pnpm smoke`).
- [ ] No write or money-moving tools exist.
- [ ] No secrets are committed (run the CI secret-scan step locally).
- [ ] All tests pass.
- [ ] The README quickstart works from a clean clone.
