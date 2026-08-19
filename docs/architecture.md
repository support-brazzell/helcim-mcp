# Architecture

This document describes the architecture of `helcim-mcp` and the design
decisions behind it.

## Overview

`helcim-mcp` is a pnpm monorepo with four packages:

| Package                | Purpose                                      |
| ---------------------- | -------------------------------------------- |
| `@helcim-mcp/core`     | Typed Helcim API client (read-safe).         |
| `@helcim-mcp/server`   | MCP server exposing read-only tools.         |
| `@helcim-mcp/webhooks` | Helcim webhook verifier.                     |
| `@helcim-mcp/fixtures` | Deterministic mock responses + test vectors. |

## Package responsibilities

### `@helcim-mcp/core`

The core client is the single point of contact with the Helcim API. It
encapsulates:

- **Authentication** — sends the `api-token` header on every request.
- **Base URL** — defaults to `https://api.helcim.com/v2`, overridable for
  the test environment (`https://api.helcim.test/v2`).
- **Idempotency** — supports the `idempotency-key` header (required by the
  Payment API for writes; the read client doesn't need it but the plumbing
  exists).
- **Error normalization** — maps HTTP status codes to typed error classes
  (`HelcimApiError`, `HelcimRateLimitError`, `HelcimNetworkError`,
  `HelcimParseError`, `HelcimConfigError`, `HelcimSafetyError`), preserving
  the original Helcim `errors` object.
- **Rate-limit handling** — reads `minute-limit-remaining` and
  `hour-limit-remaining` headers, retries on 429 with backoff.
- **Secret redaction** — every log line and error message passes through
  `redact()`.

The client is **read-only by design**. It exposes no write methods in v1.

### `@helcim-mcp/server`

The MCP server wraps the core client and exposes 13 read-only tools. It uses
the official `@modelcontextprotocol/sdk` with a stdio transport. Input
schemas are Zod objects that the SDK converts to JSON Schema for the client.

The server is **read-only by default**. There are no write or money-moving
tools. Even a token with full processing privileges cannot trigger a
financial mutation through this server.

### `@helcim-mcp/webhooks`

A standalone webhook verifier implementing Helcim's official HMAC-SHA256
scheme:

```
signedContent = `${webhook-id}.${webhook-timestamp}.${body}`
signature = base64(HMAC-SHA256(base64decode(verifierToken), signedContent))
```

It provides:

- Signature verification with constant-time comparison.
- Timestamp validation (rejects stale events to prevent replay).
- Typed event parsing (`cardTransaction`, `terminalCancel`).
- Safe logging (no secrets in errors).

### `@helcim-mcp/fixtures`

Deterministic mock Helcim responses and webhook test vectors. These are
synthetic — they never contain real merchant or customer data. They are
shaped from the official Helcim OpenAPI contract so tests exercise realistic
payload shapes.

## Design decisions

### Read-only by default

The most important design decision. An MCP server is a bridge between an LLM
and a system. If that bridge can move money, an LLM can accidentally move
money. By making the server read-only and exposing **no** write tools, we
eliminate that risk entirely. This is a hard guarantee, not a config flag.

### HTTP 200 ≠ success

Helcim explicitly warns that a 200 response does not mean the requested
action succeeded. The client surfaces `errors` in the body as typed errors
when `strictSuccess` is enabled, so callers can't be misled by a 200.

### Typed errors, preserved originals

Every error preserves the original Helcim `errors` object while exposing a
typed, machine-readable surface. This lets callers handle failures reliably
without losing the diagnostic detail Helcim provides.

### Secret redaction everywhere

The token is never logged, never exposed to the model, and never committed.
Every log line and error message passes through `redact()`.

## Data flow

```
MCP Client (LLM)
    │  JSON-RPC over stdio
    ▼
@helcim-mcp/server (MCP server)
    │  read-only tool calls
    ▼
@helcim-mcp/core (HelcimClient)
    │  HTTPS + api-token header
    ▼
Helcim API (api.helcim.com/v2)
```

Webhooks flow separately:

```
Helcim API
    │  signed webhook event
    ▼
Your webhook handler
    │  verify(headers, body)
    ▼
@helcim-mcp/webhooks (HelcimWebhookVerifier)
```

## Testing strategy

- **Unit tests** for error normalization, redaction, and query building.
- **HTTP client tests** using a mocked `fetch` to exercise status codes,
  rate-limit retries, timeouts, and malformed responses.
- **Webhook signature tests** using deterministic test vectors.
- **MCP tool schema tests** to validate input schemas and assert the
  read-only guarantee (no write tools).
- **Write-safety tests** to assert the client exposes no write methods.

See the `*.test.ts` files in each package for details.
