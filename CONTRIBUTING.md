# Contributing

Thanks for considering a contribution to `helcim-mcp`! This is an independent
community project. We welcome issues, bug reports, documentation, and code.

## Ground rules

- **Read-only by default is a hard guarantee.** Do not add write or
  money-moving tools to the MCP server. If you believe a write operation is
  genuinely needed, open an issue first to discuss the safety model.
- **No real merchant or customer data** in tests, fixtures, screenshots, or
  docs. Use the synthetic fixtures in `packages/fixtures`.
- **No secrets.** Never commit a real `HELCIM_API_TOKEN` or `verifierToken`.
- **Follow the current Helcim API contract.** The source of truth is
  https://devdocs.helcim.com/. If the API changed, update the types and docs
  accordingly.

## Development setup

```bash
pnpm install
pnpm build
pnpm test
```

## Project structure

- `packages/core` - typed Helcim API client.
- `packages/mcp` - MCP server (read-only tools).
- `packages/webhooks` - webhook verifier.
- `packages/fixtures` - deterministic mock responses + test vectors.
- `examples/` - copy-paste usage examples.
- `docs/` - architecture, environment reference, troubleshooting.

## Making changes

1. Fork the repo and create a feature branch.
2. Make small, atomic commits with meaningful messages.
3. Add or update tests. All new behavior must be tested.
4. Run `pnpm build`, `pnpm test`, `pnpm typecheck`, `pnpm lint`.
5. Open a pull request. CI runs lint, typecheck, tests, build, and a
   dependency audit - no secrets are required for PR CI.

## Commit message style

Use conventional commits:

```
feat: add list_card_batches tool
fix: handle 200-with-errors responses
test: add webhook signature vectors
docs: add environment variable reference
```

## Code of conduct

Be respectful and constructive. Harassment, trolling, and personal attacks
are not tolerated. This project is a community effort and everyone should
feel welcome to contribute.
