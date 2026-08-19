# Roadmap

This is the public roadmap for `helcim-mcp`. It reflects the current plan and
is subject to change based on community feedback and Helcim API evolution.

## v0.1 (current)

- [x] Read-only MCP server (13 tools).
- [x] Typed Helcim API client.
- [x] Webhook verifier.
- [x] Test suite + fixtures.
- [x] Docs + CI.

## v0.2 (planned)

- [ ] **Optional write operations** behind `HELCIM_ENABLE_WRITES=true`:
  - Create/update customers.
  - Create/update invoices.
  - These are non-financial mutations only. **No** payment, refund, capture,
    reversal, withdraw, or settle operations will be added without a separate
    high-risk feature flag and extensive review.
- [ ] Streamable HTTP transport for the MCP server.
- [ ] `helcim-mock` — a local mock Helcim API server for development and
      testing (extracted from `packages/fixtures`).

## v0.3 (planned)

- [ ] ACH read tools (ACH transactions, ACH batches).
- [ ] Payment Hardware API read tools (devices, terminals).
- [ ] More webhook event types as Helcim documents them.

## Backlog / ideas

- `helcim-dev` CLI — a developer CLI for Helcim (list, inspect, test).
- Helcim Next.js starter — a reference integration.
- Maintained Helcim TypeScript SDK (if community demand warrants).
- Kill Bill Helcim payment plugin.
- Popular open-source commerce framework integrations.

## Non-goals

- **Never** add money-moving tools to the MCP server by default.
- **Never** handle full card numbers. Card tokens and F6L4 only.
- **Never** increase PCI scope.
- **Never** claim official affiliation with Helcim.

## How to contribute

See [CONTRIBUTING.md](./CONTRIBUTING.md). If you want to work on a roadmap
item, open an issue first to coordinate.
