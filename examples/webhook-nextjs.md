# Example: Next.js webhook handler

This example shows how to verify Helcim webhooks in a Next.js App Router
route handler using `@helcim-mcp/webhooks`.

## Setup

```bash
npm install @helcim-mcp/webhooks
```

Set `HELCIM_VERIFIER_TOKEN` in your environment (from your Helcim account
under Integrations → Webhooks).

## Route handler

```ts
// app/api/webhooks/helcim/route.ts
import { HelcimWebhookVerifier, HelcimWebhookError } from '@helcim-mcp/webhooks';

const verifier = new HelcimWebhookVerifier(process.env.HELCIM_VERIFIER_TOKEN!);

export async function POST(req: Request) {
  // IMPORTANT: read the raw body as text. Do NOT re-serialize it.
  const body = await req.text();
  const headers = Object.fromEntries(req.headers.entries());

  try {
    const verified = verifier.verify(headers, body);

    switch (verified.event.type) {
      case 'cardTransaction': {
        // A card transaction happened. Fetch full details via the
        // Card Transaction API using the transactionId.
        const transactionId = verified.event.id;
        // ... fetch and process
        break;
      }
      case 'terminalCancel': {
        // A payment was cancelled on a device.
        const data = verified.event.data as { transactionAmount?: number; currency?: string };
        // ... process cancellation
        break;
      }
      default:
        // Unknown event type - Helcim only documents cardTransaction and
        // terminalCancel. Log and ignore.
        break;
    }

    // Return 2xx to acknowledge receipt. Helcim retries on non-2xx.
    return new Response('ok', { status: 200 });
  } catch (err) {
    if (err instanceof HelcimWebhookError) {
      // Invalid signature, stale timestamp, or malformed body.
      // Do NOT process the event. Return non-2xx so Helcim retries.
      console.warn(`[webhook] rejected: ${err.code}`);
      return new Response('invalid', { status: 401 });
    }
    console.error('[webhook] unexpected error', err);
    return new Response('error', { status: 500 });
  }
}
```

## Notes

- **Always read the raw body as text.** Re-serializing the JSON will change
  the signed content and break verification.
- **Return 2xx to acknowledge.** Helcim retries on non-2xx responses.
- **Reject stale events.** The verifier rejects events older than
  `maxAgeMs` (default 5 minutes) to prevent replay.
- **Never log the verifier token.** It is base64-decoded internally and never
  exposed.
