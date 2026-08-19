# Troubleshooting

Common issues and how to resolve them.

## The MCP server won't start

**Symptom:** `node packages/mcp/dist/index.js` exits immediately.

**Causes & fixes:**

- **Missing build output.** Run `pnpm build` first. The `dist/` directory
  must exist.
- **Missing `HELCIM_API_TOKEN`.** The server logs a warning but still starts
  (so `connection_test` can report a typed config error). Set the token to
  authenticate.

## `connection_test` returns an error

**Symptom:** The tool returns `{ error: "HelcimApiError", code: "UNAUTHORIZED", status: 401 }`.

**Fix:** Your token is invalid or inactive. Confirm it in your Helcim account
under Integrations → API Access Configurations.

**Symptom:** `{ error: "HelcimApiError", code: "FORBIDDEN", status: 403 }`.

**Fix:** Your token's permissions don't allow the requested action. For
read-only use, set General: Read, Settings: Read, Transaction Processing:
None.

## Rate limiting

**Symptom:** `{ error: "HelcimRateLimitError", code: "TOO_MANY_REQUESTS", status: 429 }`.

**Fix:** Helcim limits are 5 concurrent calls, 100/minute, 3000/hour. The
client retries on 429 with backoff. If you hit the limit repeatedly, reduce
request volume or add delays between calls.

## Webhook verification fails

**Symptom:** `HelcimWebhookError: Webhook signature does not match`.

**Causes & fixes:**

- **Wrong verifier token.** Confirm it in your Helcim account under
  Integrations → Webhooks. The verifier base64-decodes it internally - do
  NOT base64-encode it yourself.
- **Tampered body.** The body must be the exact raw string Helcim sent. Do
  not re-serialize or reformat it before verification.
- **Stale event.** Events older than `maxAgeMs` (default 5 minutes) are
  rejected to prevent replay. If you're processing delayed events, increase
  `maxAgeMs`.

## HTTP 200 but the data looks wrong

Helcim explicitly warns that HTTP 200 does not mean the action succeeded.
Always inspect the response body. The client surfaces `errors` in the body
as typed errors when `strictSuccess` is enabled.

## I see `<redacted-token>` in output

That's the redaction working. Token-like strings, card numbers, and F6L4
values are replaced with `<redacted-...>` placeholders in all log lines and
error messages. This is intentional and by design.

## I want to test against the Helcim test environment

Set `HELCIM_BASE_URL=https://api.helcim.test/v2` and use a developer test
account token. See Helcim's [developer testing](https://devdocs.helcim.com/docs/developer-testing)
guide.

## I want to add a write operation

**Please don't.** The MCP server is read-only by default and this is a hard
guarantee. If you believe a write operation is genuinely needed, open an
issue to discuss the safety model first. See [ROADMAP.md](../ROADMAP.md).
