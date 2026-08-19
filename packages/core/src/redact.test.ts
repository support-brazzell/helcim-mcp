import { describe, expect, it } from 'vitest';
import { maskToken, redact, redactValue } from './redact.js';

const TOKEN = 'hct_9f8e7d6c5b4a39281706f5e4d3c2b1a0f9e8d7c6';
const CARD = '4111111111111111';
const F6L4 = '5454545454';

describe('redact', () => {
  it('redacts token-like strings (20+ chars)', () => {
    expect(redact(TOKEN)).toBe('<redacted-token>');
  });

  it('redacts 13-19 digit card numbers', () => {
    expect(redact(CARD)).toBe('<redacted-card>');
  });

  it('redacts card numbers grouped by spaces or dashes', () => {
    expect(redact('4111 1111 1111 1111')).toBe('<redacted-card>');
    expect(redact('4111-1111-1111-1111')).toBe('<redacted-card>');
  });

  it('redacts 10-digit F6L4 values', () => {
    expect(redact(F6L4)).toBe('<redacted-card-f6l4>');
  });

  it('redacts multiple secrets in a single string', () => {
    const input = `token=${TOKEN} card=${CARD} f6l4=${F6L4}`;
    const out = redact(input);
    expect(out).not.toContain(TOKEN);
    expect(out).not.toContain(CARD);
    expect(out).not.toContain(F6L4);
    expect(out).toContain('<redacted-token>');
    expect(out).toContain('<redacted-card>');
    expect(out).toContain('<redacted-card-f6l4>');
  });

  it('preserves dates', () => {
    expect(redact('created 2024-01-15 at 14:30:00')).toBe('created 2024-01-15 at 14:30:00');
  });

  it('preserves ordinary numeric IDs and alphanumeric codes', () => {
    expect(redact('customer 12345 invoice INV-2024-001 batch 987654321')).toBe(
      'customer 12345 invoice INV-2024-001 batch 987654321',
    );
  });

  it('preserves short tokens (under 20 chars)', () => {
    expect(redact('short-token-123')).toBe('short-token-123');
  });

  it('handles empty input', () => {
    expect(redact('')).toBe('');
    expect(redact(undefined as unknown as string)).toBe(undefined);
  });

  it('treats exactly-10-digit numeric IDs as F6L4 (documented tradeoff)', () => {
    expect(redact('1234567890')).toBe('<redacted-card-f6l4>');
  });
});

describe('redactValue', () => {
  it('deep-redacts nested secrets in objects and arrays, in place', () => {
    const value = {
      customer: { cardNumber: CARD, cardF6L4: F6L4 },
      tokens: [TOKEN, 'safe'],
      amount: 12.5,
      dateCreated: '2024-01-15',
      id: 12345,
    };
    const out = redactValue(value);
    expect(out).toBe(value); // mutates and returns the same reference
    expect(value.customer.cardNumber).toBe('<redacted-card>');
    expect(value.customer.cardF6L4).toBe('<redacted-card-f6l4>');
    expect(value.tokens[0]).toBe('<redacted-token>');
    expect(value.tokens[1]).toBe('safe');
    expect(value.amount).toBe(12.5);
    expect(value.dateCreated).toBe('2024-01-15');
    expect(value.id).toBe(12345);
  });

  it('redacts plain strings', () => {
    expect(redactValue(CARD)).toBe('<redacted-card>');
  });

  it('leaves primitives untouched', () => {
    expect(redactValue(42)).toBe(42);
    expect(redactValue(null)).toBe(null);
    expect(redactValue(true)).toBe(true);
  });
});

describe('maskToken', () => {
  it('keeps only the last 4 chars visible', () => {
    expect(maskToken(TOKEN)).toBe(`••••${TOKEN.slice(-4)}`);
  });

  it('fully redacts tokens of 4 chars or fewer', () => {
    expect(maskToken('abcd')).toBe('<redacted-token>');
    expect(maskToken('ab')).toBe('<redacted-token>');
    expect(maskToken('')).toBe('<redacted-token>');
  });
});
