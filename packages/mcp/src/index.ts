#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { HelcimClient, HelcimError, redact } from '@helcim-mcp/core';
import { tools } from './tools.js';

/**
 * Creates the Helcim MCP server.
 *
 * SAFETY:
 * - Only READ operations are exposed. There are no payment, refund, capture,
 *   reversal, withdraw, settle, or delete tools.
 * - This server NEVER moves money. Even with a token that has processing
 *   privileges, an agent using this server physically cannot trigger a
 *   financial mutation.
 *
 * CREDENTIALS:
 * - Reads HELCIM_API_TOKEN from the environment. Never from code, never
 *   logged, always redacted in errors and output.
 */
export function createServer(): McpServer {
  const apiToken = process.env.HELCIM_API_TOKEN ?? '';
  const baseUrl = process.env.HELCIM_BASE_URL ?? undefined;
  const debug = process.env.HELCIM_DEBUG === 'true';
  const timeoutMs = process.env.HELCIM_TIMEOUT_MS
    ? Number.parseInt(process.env.HELCIM_TIMEOUT_MS, 10)
    : 15_000;

  const client = new HelcimClient({
    apiToken,
    baseUrl,
    debug,
    timeoutMs,
  });

  const server = new McpServer(
    {
      name: 'helcim-mcp',
      version: '0.1.0',
    },
    {
      capabilities: {
        tools: {},
      },
      instructions: `Helcim MCP server - READ-ONLY. This server exposes safe read operations against the Helcim API (customers, invoices, card transactions, card batches, recurring payment plans, subscriptions, connection test). It is deliberately NOT able to create, update, delete, or move money. No financial mutation tools exist in this server. Credentials are protected: the API token is read from the HELCIM_API_TOKEN environment variable, never logged, and redacted from all output.`,
    },
  );

  // ------------------------------------------------------------------
  // Tool registry - iterate the declarative tool list.
  // ------------------------------------------------------------------

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.input },
      async (args) => {
        try {
          const result = await dispatchTool(tool.name, args, client);
          return { content: [{ type: 'text', text: JSON.stringify(redactSafe(result)) }] };
        } catch (err) {
          return toErrorResult(err);
        }
      },
    );
  }

  return server;
}

/** Routes a validated tool call to the appropriate client method. */
async function dispatchTool(name: string, args: unknown, client: HelcimClient): Promise<unknown> {
  const a = (args ?? {}) as Record<string, unknown>;
  switch (name) {
    case 'connection_test': {
      const res = await client.connectionTest();
      return { success: true, message: res.data.message, baseUrl: client.baseUrl };
    }
    case 'list_customers': {
      const res = await client.listCustomers(a as never);
      return { count: res.data.length, customers: res.data };
    }
    case 'get_customer': {
      const res = await client.getCustomer(Number(a.customerId));
      return res.data;
    }
    case 'list_invoices': {
      const res = await client.listInvoices(a as never);
      return { count: res.data.length, invoices: res.data };
    }
    case 'get_invoice': {
      const res = await client.getInvoice(Number(a.invoiceId));
      return res.data;
    }
    case 'list_card_transactions': {
      const res = await client.listCardTransactions(a as never);
      return { count: res.data.length, transactions: res.data };
    }
    case 'get_card_transaction': {
      const res = await client.getCardTransaction(Number(a.transactionId));
      return res.data;
    }
    case 'list_card_batches': {
      const res = await client.listCardBatches(a as never);
      return { count: res.data.length, batches: res.data };
    }
    case 'get_card_batch': {
      const res = await client.getCardBatch(Number(a.cardBatchId));
      return res.data;
    }
    case 'list_payment_plans': {
      const res = await client.listPaymentPlans(a as never);
      return { count: res.data.length, plans: res.data };
    }
    case 'get_payment_plan': {
      const res = await client.getPaymentPlan(Number(a.paymentPlanId));
      return res.data;
    }
    case 'list_subscriptions': {
      const res = await client.listSubscriptions(a as never);
      return { count: res.data.length, subscriptions: res.data };
    }
    case 'get_subscription': {
      const res = await client.getSubscription(Number(a.subscriptionId));
      return res.data;
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

/** Deep-redacts sensitive values (tokens, card numbers) in tool output. */
function redactSafe<T>(data: T): T {
  return JSON.parse(redact(JSON.stringify(data))) as T;
}

/** Converts any error to a safe, redacted MCP error result. */
function toErrorResult(err: unknown): { content: { type: 'text'; text: string }[]; isError: true } {
  if (err instanceof HelcimError) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: err.name,
            code: err.code,
            status: err.status,
            messages: err.messages,
          }),
        },
      ],
      isError: true,
    };
  }
  if (err instanceof Error) {
    return {
      content: [
        { type: 'text', text: JSON.stringify({ error: err.name, message: redact(err.message) }) },
      ],
      isError: true,
    };
  }
  return {
    content: [{ type: 'text', text: JSON.stringify({ error: 'Unknown error' }) }],
    isError: true,
  };
}

/* ------------------------------------------------------------------ */
/* Stdio entrypoint                                                    */
/* ------------------------------------------------------------------ */

async function main() {
  if (!process.env.HELCIM_API_TOKEN) {
    // Do not hard-fail on missing token: the server can start and the
    // connection_test tool will report a typed config error. But log loudly.
    process.stderr.write(
      '[helcim-mcp] WARNING: HELCIM_API_TOKEN is not set. Set it to authenticate with the Helcim API.\n',
    );
  }
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(
    `[helcim-mcp] fatal: ${redact(err instanceof Error ? err.message : String(err))}\n`,
  );
  process.exit(1);
});
