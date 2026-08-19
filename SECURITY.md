# Security Policy

## Supported versions

| Version | Supported          |
| ------- | ------------------ |
| 0.1.x   | :white_check_mark: |

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Email security reports to the maintainer privately. You can reach the
maintainer via the GitHub security advisory workflow (use the "Report a
vulnerability" button on the repository's Security tab) or by opening a
private advisory.

We aim to acknowledge reports within 48 hours and to ship a fix as soon as
practically possible. Please include:

- A description of the vulnerability and its impact.
- Steps to reproduce.
- Whether it affects the MCP server, the core client, or the webhook verifier.

## Security model

This project is designed around a **read-only-by-default** security model.

### Credentials

- The Helcim API token is read **only** from the `HELCIM_API_TOKEN`
  environment variable. It is never hardcoded, never committed, and never
  logged.
- All log lines and error messages are passed through `redact()` before
  output. Token-like strings (20+ chars), card numbers (13-19 digits), and
  F6L4 card values are replaced with `<redacted-...>` placeholders.
- The token is never exposed to the model. The MCP server returns only
  redacted data and typed error codes.

### Financial safety

- **The MCP server is read-only by default and cannot move money.**
- There are **no** payment, refund, capture, reversal, withdraw, settle, or
  delete tools. Even a token with full processing privileges cannot trigger a
  financial mutation through this server, because no such code path exists.
- The core client exposes **no** write methods in v1. If a future version
  adds writes, it MUST require an explicit `HELCIM_ENABLE_WRITES=true`
  environment variable AND a separate high-risk feature flag for financial
  mutations, with strong documentation and tests.
- HTTP 200 is **not** treated as success. Helcim explicitly warns that a 200
  response does not mean the requested action succeeded; the response body
  must be inspected. The client surfaces `errors` in the body as typed
  errors when `strictSuccess` is enabled.

### Webhook verification

- Webhook signatures are verified using Helcim's official HMAC-SHA256 scheme
  with **constant-time** comparison (`crypto.timingSafeEqual`).
- Timestamps are validated and events older than the configured `maxAgeMs`
  (default 5 minutes) are rejected to prevent replay attacks.
- Only documented event types (`cardTransaction`, `terminalCancel`) are
  recognized.

### PCI scope

- This project does **not** handle, store, or transmit full card numbers.
- It works with card tokens and F6L4 representations only.
- It does not increase PCI scope. See Helcim's
  [PCI compliance guidance](https://devdocs.helcim.com/docs/pci-compliance-scope)
  for details.

## Dependency auditing

- Dependencies are pinned via the pnpm lockfile.
- CI runs `pnpm audit` to detect known vulnerabilities in the dependency
  tree.
- We use `onlyBuiltDependencies` to control which packages may run install
  scripts (currently only `esbuild`).

## Secret scanning

- `.env` files are gitignored. Only `.env.example` is committed.
- CI runs a secret-scanning step to detect accidentally committed tokens.
- Never commit a real `HELCIM_API_TOKEN` or `verifierToken`.
