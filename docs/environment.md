# Environment Variable Reference

This document lists every environment variable used by `helcim-mcp`.

## MCP server (`@helcim-mcp/server`)

| Variable            | Required | Default                     | Description                                                                                                                           |
| ------------------- | -------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `HELCIM_API_TOKEN`  | Yes      | —                           | Your Helcim API token (from an API Access Configuration). Read-only use: General: Read, Settings: Read, Transaction Processing: None. |
| `HELCIM_BASE_URL`   | No       | `https://api.helcim.com/v2` | Override the base URL. Use `https://api.helcim.test/v2` for the Helcim test environment.                                              |
| `HELCIM_DEBUG`      | No       | `false`                     | Set to `true` to enable redacted request logging.                                                                                     |
| `HELCIM_TIMEOUT_MS` | No       | `15000`                     | Request timeout in milliseconds.                                                                                                      |

## Webhook verifier (`@helcim-mcp/webhooks`)

| Variable                | Required     | Default | Description                                                        |
| ----------------------- | ------------ | ------- | ------------------------------------------------------------------ |
| `HELCIM_VERIFIER_TOKEN` | For webhooks | —       | Your Helcim webhook verifier token (from Integrations → Webhooks). |

## Write operations (future)

| Variable               | Required | Default | Description                                                                                                                                                              |
| ---------------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `HELCIM_ENABLE_WRITES` | No       | `false` | **Not yet implemented.** When a future version adds write operations, they will require this to be `true` AND a separate high-risk feature flag for financial mutations. |

## Example `.env`

```bash
# Required for the MCP server
HELCIM_API_TOKEN=your_token_here

# Optional
HELCIM_BASE_URL=https://api.helcim.com/v2
HELCIM_DEBUG=false
HELCIM_TIMEOUT_MS=15000

# Required only if you use the webhook verifier
HELCIM_VERIFIER_TOKEN=your_verifier_token_here
```

## Security notes

- **Never commit a real token.** `.env` files are gitignored. Only
  `.env.example` is committed.
- The token is read only from the environment, never from code.
- The token is never logged. All log lines and error messages pass through
  `redact()`.
