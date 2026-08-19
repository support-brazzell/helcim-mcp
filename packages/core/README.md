# @helcim-mcp/core

Typed Helcim API client — read-safe, idempotency-aware, with normalized
errors and secret redaction.

This is part of the [helcim-mcp](https://github.com/tejasghalsasi/helcim-mcp)
monorepo. See the root [README](../../README.md) for full documentation.

## Usage

```ts
import { HelcimClient } from '@helcim-mcp/core';

const client = new HelcimClient({ apiToken: process.env.HELCIM_API_TOKEN! });
const customers = await client.listCustomers({ limit: 10 });
```

**Read-only by default.** This client exposes no write or money-moving
methods in v1.
