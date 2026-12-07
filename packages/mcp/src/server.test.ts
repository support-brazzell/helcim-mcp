import { describe, expect, it } from 'vitest';
import { tools, redactSafe } from './tools.js';
import { redact } from '@helcim-mcp/core';
import { HelcimApiError } from '@helcim-mcp/core';
import { toErrorResult } from './output.js';

/**
 * MCP server tests.
 *
 * The most important guarantee is the READ-ONLY safety model: the server
 * must expose exactly the 13 read-only tools and NO write or money-moving
 * tools. These tests assert that contract so a future change can't silently
 * add a dangerous tool.
 */

const READ_ONLY_TOOL_NAMES = [
  'connection_test',
  'list_customers',
  'get_customer',
  'list_invoices',
  'get_invoice',
  'list_card_transactions',
  'get_card_transaction',
  'list_card_batches',
  'get_card_batch',
  'list_payment_plans',
  'get_payment_plan',
  'list_subscriptions',
  'get_subscription',
];

/** Substrings that would indicate a write or money-moving tool (name check). */
const WRITE_KEYWORDS = [
  'create',
  'update',
  'delete',
  'refund',
  'capture',
  'reverse',
  'withdraw',
  'settle',
  'purchase',
  'void',
  'charge',
  'tokenize',
];

/** Financial-action verbs matched as whole words in descriptions (avoids false positives like "settlement"). */
const WRITE_ACTIONS_IN_DESC =
  /\b(create|update|delete|refund|capture|reverse|withdraw|settle|purchase|pay|void|charge)\b/i;

describe('tool registry (read-only safety)', () => {
  it('exposes exactly the 13 read-only tools', () => {
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([...READ_ONLY_TOOL_NAMES].sort());
  });

  it('exposes NO write or money-moving tools', () => {
    for (const tool of tools) {
      for (const kw of WRITE_KEYWORDS) {
        expect(tool.name).not.toContain(kw);
      }
      // Description check uses whole-word matching to avoid false positives
      // (e.g. "settlement units" contains "settle").
      expect(tool.description).not.toMatch(WRITE_ACTIONS_IN_DESC);
    }
  });

  it('every tool has a name, description, and Zod input schema', () => {
    for (const tool of tools) {
      expect(tool.name).toBeTypeOf('string');
      expect(tool.name.length).toBeGreaterThan(0);
      expect(tool.description).toBeTypeOf('string');
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.input).toBeDefined();
      expect(typeof tool.input.parse).toBe('function');
    }
  });

  it('tool names are unique', () => {
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('input schema validation', () => {
  it('list_customers accepts valid input', () => {
    const tool = tools.find((t) => t.name === 'list_customers')!;
    const parsed = tool.input.parse({ limit: 10, page: 1 });
    expect(parsed.limit).toBe(10);
  });

  it('list_customers rejects limit > 100', () => {
    const tool = tools.find((t) => t.name === 'list_customers')!;
    expect(() => tool.input.parse({ limit: 101 })).toThrow();
  });

  it('list_customers rejects unknown fields', () => {
    const tool = tools.find((t) => t.name === 'list_customers')!;
    expect(() => tool.input.parse({ bogus: true })).toThrow();
  });

  it('list_invoices rejects an invalid status enum', () => {
    const tool = tools.find((t) => t.name === 'list_invoices')!;
    expect(() => tool.input.parse({ status: 'NOT_A_STATUS' })).toThrow();
  });

  it('list_invoices accepts a valid status', () => {
    const tool = tools.find((t) => t.name === 'list_invoices')!;
    const parsed = tool.input.parse({ status: 'DUE' });
    expect(parsed.status).toBe('DUE');
  });

  it('list_card_transactions rejects limit > 1000', () => {
    const tool = tools.find((t) => t.name === 'list_card_transactions')!;
    expect(() => tool.input.parse({ limit: 1001 })).toThrow();
  });

  it('get_customer requires customerId', () => {
    const tool = tools.find((t) => t.name === 'get_customer')!;
    expect(() => tool.input.parse({})).toThrow();
    expect(tool.input.parse({ customerId: 123 }).customerId).toBe(123);
  });

  it('list_subscriptions accepts hasFailedPayments boolean', () => {
    const tool = tools.find((t) => t.name === 'list_subscriptions')!;
    const parsed = tool.input.parse({ hasFailedPayments: true });
    expect(parsed.hasFailedPayments).toBe(true);
  });

  it('list_payment_plans accepts offset/limit/sortBy', () => {
    const tool = tools.find((t) => t.name === 'list_payment_plans')!;
    const parsed = tool.input.parse({ offset: 0, limit: 20, sortBy: 'id.asc' });
    expect(parsed.offset).toBe(0);
    expect(parsed.limit).toBe(20);
    expect(parsed.sortBy).toBe('id.asc');
  });
});

describe('redaction in tool output', () => {
  it('redacts token-like strings', () => {
    const out = redact('token=abc123def456ghi789jkl012mno345pqr678stu');
    expect(out).not.toContain('abc123def456ghi789jkl012mno345pqr678stu');
    expect(out).toContain('<redacted-token>');
  });

  it('redacts card numbers', () => {
    const out = redact('card 4111111111111111');
    expect(out).not.toContain('4111111111111111');
    expect(out).toContain('<redacted-card>');
  });

  it('redacts F6L4 values', () => {
    const out = redact('f6l4 5454545454');
    expect(out).not.toContain('5454545454');
    expect(out).toContain('<redacted-card-f6l4>');
  });

  it('preserves dates and ordinary IDs', () => {
    const out = redact('invoice 28658838 created 2024-05-13 12:49:06');
    expect(out).toContain('28658838');
    expect(out).toContain('2024-05-13');
  });
});

describe('redactSafe (tool output)', () => {
  it('keeps numeric values intact so output stays valid JSON', () => {
    // Regression: redacting the serialized JSON replaced 10-digit numbers
    // with "<redacted-card-f6l4>", producing unparseable JSON.
    const payload = {
      customerId: 2488717,
      phone: 4035551234,
      transactionId: 1234567890,
      amount: 100.99,
      created: '2024-05-13 12:49:06',
    };
    const out = redactSafe(payload);
    expect(() => JSON.parse(JSON.stringify(out))).not.toThrow();
    expect(out).toEqual(payload);
  });

  it('still redacts secrets in string values, recursively', () => {
    const out = redactSafe({
      card: '4111111111111111',
      nested: { f6l4: '5454545454', token: 'abc123def456ghi789jkl012mno345pqr678stu' },
    });
    expect(out).toEqual({
      card: '<redacted-card>',
      nested: { f6l4: '<redacted-card-f6l4>', token: '<redacted-token>' },
    });
  });

  it('redacts numeric card data and sensitive object keys', () => {
    const out = redactSafe({
      cardNumber: 4111111111111111,
      cardF6L4: 5454545454,
      nested: [{ abc123def456ghi789jkl012mno345pqr678stu: 'safe' }],
    });
    expect(out).toEqual({
      cardNumber: '<redacted-card>',
      cardF6L4: '<redacted-card-f6l4>',
      nested: [{ '<redacted-token>': 'safe' }],
    });
  });

  it('fails closed when redacted keys collide', () => {
    expect(() => redactSafe({ '4111111111111111': 'first', '5555555555554444': 'second' })).toThrow(
      'object keys collide',
    );
  });

  it('preserves plausible named millisecond timestamps but redacts card-length numbers', () => {
    expect(redactSafe({ timestamp: 1700000000000, cardNumber: 4111111111111 })).toEqual({
      timestamp: 1700000000000,
      cardNumber: '<redacted-card>',
    });
  });
});

describe('tool error output', () => {
  it('redacts secrets from Helcim error messages', () => {
    const error = new HelcimApiError('request failed', {
      code: 'BAD_REQUEST',
      errors: ['card 4111111111111111', 'token abc123def456ghi789jkl012mno345pqr678stu'],
    });
    const result = toErrorResult(error);
    const text = result.content[0]!.text;
    expect(text).not.toContain('4111111111111111');
    expect(text).not.toContain('abc123def456ghi789jkl012mno345pqr678stu');
    expect(JSON.parse(text).messages).toEqual(['card <redacted-card>', 'token <redacted-token>']);
  });
});
