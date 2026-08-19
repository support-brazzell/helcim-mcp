# Example: Using the core client

This example shows how to use `@helcim-mcp/core` directly (without the MCP
server) to query the Helcim API.

## Setup

```bash
npm install @helcim-mcp/core
```

Set `HELCIM_API_TOKEN` in your environment.

## Basic usage

```ts
import { HelcimClient } from '@helcim-mcp/core';

const client = new HelcimClient({
  apiToken: process.env.HELCIM_API_TOKEN!,
});

// Connection test
const conn = await client.connectionTest();
console.log(conn.data.message); // "Connection Successful"

// List customers
const customers = await client.listCustomers({ limit: 10 });
console.log(customers.data);

// List outstanding invoices
const due = await client.listInvoices({ status: 'DUE' });
console.log(due.data);

// List recent card transactions
const txns = await client.listCardTransactions({ limit: 5 });
console.log(txns.data);

// List subscriptions with failed payments
const subs = await client.listSubscriptions({ hasFailedPayments: true });
console.log(subs.data);
```

## Error handling

```ts
import { HelcimClient, HelcimApiError, HelcimRateLimitError } from '@helcim-mcp/core';

const client = new HelcimClient({ apiToken: process.env.HELCIM_API_TOKEN! });

try {
  const res = await client.listCustomers();
  console.log(res.data);
} catch (err) {
  if (err instanceof HelcimRateLimitError) {
    console.error('Rate limited, retry after', err.retryAfterSeconds, 's');
  } else if (err instanceof HelcimApiError) {
    console.error(`API error ${err.status}:`, err.messages);
  } else {
    console.error('Other error:', err);
  }
}
```

## Redaction

```ts
import { redact, maskToken } from '@helcim-mcp/core';

console.log(redact('token=abc123def456ghi789jkl012mno345pqr678stu')); // <redacted-token>
console.log(maskToken('abc123def456ghi789jkl012mno345pqr678stu')); // ••••stu
```

## Notes

- The client is **read-only by design**. It exposes no write methods in v1.
- HTTP 200 does not mean success. The client surfaces `errors` in the body
  as typed errors when `strictSuccess` is enabled.
- The token is never logged. All log lines and error messages pass through
  `redact()`.
