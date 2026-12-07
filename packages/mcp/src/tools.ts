import { z } from 'zod';
import { redact } from '@helcim-mcp/core';
import type {
  ListCustomersQuery,
  ListInvoicesQuery,
  ListCardTransactionsQuery,
  ListCardBatchesQuery,
  ListPaymentPlansQuery,
  ListSubscriptionsQuery,
} from '@helcim-mcp/core';

/**
 * Zod input schemas for every MCP tool. These are the contract between an
 * MCP client (LLM) and the Helcim API - validated strictly so a model can't
 * send malformed queries. The MCP SDK converts these to JSON Schema for the
 * client automatically.
 */

export const connectionTestInput = z.object({}).strict();

export const listCustomersInput = z
  .object({
    search: z
      .string()
      .optional()
      .describe(
        'Partial match on contactName, businessName, customerCode, city, phone, email. Use only one query field per request.',
      ),
    customerCode: z
      .string()
      .optional()
      .describe('Existing customer code. Use only one query field per request.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Max customers per request (max 100, default 100).'),
    page: z.number().int().min(1).optional().describe('Page number of results.'),
    includeCards: z
      .enum(['yes'])
      .optional()
      .describe('Set to "yes" to include stored card references (F6L4 only).'),
  })
  .strict();

export const getCustomerInput = z
  .object({
    customerId: z.number().int().describe('The Helcim customer ID.'),
  })
  .strict();

export const listInvoicesInput = z
  .object({
    page: z.number().int().min(1).optional().describe('Page number (default 1).'),
    dateStart: z
      .string()
      .optional()
      .describe('Created on/after. Format YYYY-MM-DD or YYYY-MM-DD HH:MM:SS.'),
    dateEnd: z
      .string()
      .optional()
      .describe('Created on/before. Format YYYY-MM-DD or YYYY-MM-DD HH:MM:SS.'),
    invoiceNumber: z.string().optional().describe('Exact invoice number (case-insensitive).'),
    customerId: z.string().optional().describe('Filter by customer ID.'),
    status: z
      .enum([
        'CANCELLED',
        'DUE',
        'PAID',
        'SHIPPED',
        'COMPLETED',
        'REFUNDED',
        'APP',
        'IN_PROGRESS',
        'OVERDUE',
        'FOR_APPROVAL',
        'APPROVED',
      ])
      .optional()
      .describe('Filter by invoice status.'),
    type: z
      .enum([
        'ESTIMATE',
        'QUOTE',
        'ORDER',
        'PURCHASE_ORDER',
        'INVOICE',
        'STATEMENT',
        'REGISTRATION',
        'CREDIT',
      ])
      .optional()
      .describe('Filter by invoice type.'),
    currency: z.enum(['CAD', 'USD']).optional().describe('Filter by currency.'),
    withConvenienceFee: z
      .union([z.literal(0), z.literal(1)])
      .optional()
      .describe('1 to include convenience fee.'),
    withOrderFields: z
      .union([z.literal(0), z.literal(1)])
      .optional()
      .describe('1 to include orderFields array.'),
    convenienceFeeEnabled: z
      .union([z.literal(0), z.literal(1)])
      .optional()
      .describe('Filter by whether convenience fee is enabled (1/0).'),
  })
  .strict();

export const getInvoiceInput = z
  .object({
    invoiceId: z.number().int().describe('The Helcim invoice ID.'),
  })
  .strict();

export const listCardTransactionsInput = z
  .object({
    dateFrom: z.string().optional().describe('Transactions created from (Mountain Time).'),
    dateTo: z.string().optional().describe('Transactions created until (Mountain Time).'),
    search: z.string().optional().describe('Search term.'),
    customerCode: z.string().optional().describe('Customer code associated with the transaction.'),
    invoiceNumber: z
      .string()
      .optional()
      .describe('Invoice number associated with the transaction.'),
    cardToken: z.string().optional().describe('Card token associated with the transaction.'),
    cardBatchId: z.number().int().optional().describe('Batch id associated with the transaction.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .optional()
      .describe('Max transactions per request (max 1000, default 1000).'),
    page: z.number().int().min(1).optional().describe('Page number.'),
  })
  .strict();

export const getCardTransactionInput = z
  .object({
    transactionId: z.number().int().describe('The Helcim transaction ID.'),
  })
  .strict();

export const listCardBatchesInput = z
  .object({
    batchNumber: z.number().int().optional().describe('The batch number (not batch ID).'),
    terminalId: z.number().int().optional().describe('The terminal ID.'),
    collectStats: z.boolean().optional().describe('Whether to collect batch statistics.'),
  })
  .strict();

export const getCardBatchInput = z
  .object({
    cardBatchId: z.number().int().describe('The Helcim card batch ID.'),
    collectStats: z.boolean().optional().describe('Whether to collect batch statistics.'),
  })
  .strict();

export const listPaymentPlansInput = z
  .object({
    limit: z.number().int().min(1).optional().describe('Number of records to return.'),
    offset: z.number().int().min(0).optional().describe('Starting index (default 0).'),
    sortBy: z
      .string()
      .optional()
      .describe('Sort preference, e.g. "id.asc" or "recurringAmount.desc".'),
    status: z.string().optional().describe('Filter by status.'),
    currency: z.enum(['CAD', 'USD']).optional().describe('Filter by currency.'),
    paymentMethod: z.string().optional().describe('Filter by payment method.'),
  })
  .strict();

export const getPaymentPlanInput = z
  .object({
    paymentPlanId: z.number().int().describe('The Helcim payment plan ID.'),
  })
  .strict();

export const listSubscriptionsInput = z
  .object({
    limit: z.number().int().min(1).optional().describe('Number of records to return.'),
    offset: z.number().int().min(0).optional().describe('Starting index (default 0).'),
    sortBy: z.string().optional().describe('Sort preference, e.g. "id.asc" or "dateBilling.desc".'),
    status: z.string().optional().describe('Filter by status.'),
    paymentPlanId: z.number().int().optional().describe('Filter by payment plan ID.'),
    customerCode: z.string().optional().describe('Filter by customer code.'),
    hasFailedPayments: z
      .boolean()
      .optional()
      .describe('Filter by whether the subscription has failed payments.'),
  })
  .strict();

export const getSubscriptionInput = z
  .object({
    subscriptionId: z.number().int().describe('The Helcim subscription ID.'),
  })
  .strict();

/* ------------------------------------------------------------------ */
/* Tool metadata (name + description)                                  */
/* ------------------------------------------------------------------ */

export interface ToolDef {
  name: string;
  description: string;
  input: z.ZodTypeAny;
}

export const tools: ToolDef[] = [
  {
    name: 'connection_test',
    description:
      'Verify connectivity and authentication with the Helcim API. Returns a success message or a typed error. Use this first to confirm the token is valid.',
    input: connectionTestInput,
  },
  {
    name: 'list_customers',
    description:
      'List Helcim customers. Supports partial search, customer code lookup, pagination, and optionally including stored card references (card F6L4 only - never full card numbers).',
    input: listCustomersInput,
  },
  {
    name: 'get_customer',
    description: 'Get a single Helcim customer by numeric ID.',
    input: getCustomerInput,
  },
  {
    name: 'list_invoices',
    description:
      'List Helcim invoices with filters for status, type, currency, date range, invoice number, and customer. Useful for "what invoices are outstanding?" (filter status=DUE or OVERDUE).',
    input: listInvoicesInput,
  },
  {
    name: 'get_invoice',
    description: 'Get a single Helcim invoice by numeric ID.',
    input: getInvoiceInput,
  },
  {
    name: 'list_card_transactions',
    description:
      'List Helcim card transactions with optional filters (date range, customer code, invoice number, card token, batch). Up to 1000 per page.',
    input: listCardTransactionsInput,
  },
  {
    name: 'get_card_transaction',
    description: 'Get a single Helcim card transaction by transaction ID.',
    input: getCardTransactionInput,
  },
  {
    name: 'list_card_batches',
    description: 'List Helcim card batches (settlement units).',
    input: listCardBatchesInput,
  },
  {
    name: 'get_card_batch',
    description: 'Get a single Helcim card batch by batch ID.',
    input: getCardBatchInput,
  },
  {
    name: 'list_payment_plans',
    description: 'List Helcim recurring payment plans (offset/limit pagination).',
    input: listPaymentPlansInput,
  },
  {
    name: 'get_payment_plan',
    description: 'Get a single Helcim recurring payment plan by ID.',
    input: getPaymentPlanInput,
  },
  {
    name: 'list_subscriptions',
    description:
      'List Helcim recurring subscriptions (offset/limit pagination). Filter by status, payment plan, customer code, failed payments, etc.',
    input: listSubscriptionsInput,
  },
  {
    name: 'get_subscription',
    description: 'Get a single Helcim recurring subscription by ID.',
    input: getSubscriptionInput,
  },
];

export type {
  ListCustomersQuery,
  ListInvoicesQuery,
  ListCardTransactionsQuery,
  ListCardBatchesQuery,
  ListPaymentPlansQuery,
  ListSubscriptionsQuery,
};

/* ------------------------------------------------------------------ */
/* Tool output redaction                                               */
/* ------------------------------------------------------------------ */

/**
 * Deep-redacts sensitive values (tokens, card numbers) in tool output.
 *
 * Preserve ordinary numeric IDs while redacting card-length numbers and numeric
 * F6L4 values. Keys are redacted too; reject collisions rather than silently
 * losing data when two keys redact to the same value.
 */
export function redactSafe(data: unknown, key = ''): unknown {
  if (typeof data === 'string') return redact(data);
  if (typeof data === 'number') {
    const digits = String(data);
    // A named millisecond timestamp in a plausible range is not a card number.
    if (
      /^(timestamp|createdTimestamp|updatedTimestamp)$/i.test(key) &&
      data >= 946684800000 &&
      data <= 4102444800000 &&
      Number.isInteger(data)
    ) {
      return data;
    }
    if (/^\d{13,19}$/.test(digits)) return '<redacted-card>';
    if (/f6l4/i.test(key) && /^\d{10}$/.test(digits)) return '<redacted-card-f6l4>';
    return data;
  }
  if (Array.isArray(data)) return data.map((value) => redactSafe(value));
  if (data && typeof data === 'object') {
    const result: Record<string, unknown> = Object.create(null);
    for (const [name, value] of Object.entries(data)) {
      const safeName = redact(name);
      if (Object.hasOwn(result, safeName)) {
        throw new Error('Cannot safely redact tool output: object keys collide');
      }
      result[safeName] = redactSafe(value, name);
    }
    return result;
  }
  return data;
}
