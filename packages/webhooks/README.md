# @helcim-mcp/webhooks

Standalone Helcim webhook verification — HMAC-SHA256 signature verification,
timestamp validation, replay protection, typed events, and safe logging.

This is part of the [helcim-mcp](https://github.com/tejasghalsasi/helcim-mcp)
monorepo. See the root [README](../../README.md) for full documentation.

## Usage

```ts
import { HelcimWebhookVerifier } from '@helcim-mcp/webhooks';

const verifier = new HelcimWebhookVerifier(process.env.HELCIM_VERIFIER_TOKEN!);
const verified = verifier.verify(headers, body);
```
