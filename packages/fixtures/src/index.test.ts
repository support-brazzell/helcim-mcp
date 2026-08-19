import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import {
  mockCustomers,
  mockInvoices,
  mockCardTransactions,
  mockCardBatches,
  mockPaymentPlans,
  mockSubscriptions,
  webhookTestVector,
} from './index.js';

/**
 * Validates the deterministic fixtures are internally consistent.
 *
 * The webhook test vectors are the most important: we recompute the HMAC
 * signature from the verifierToken + signed content and assert it matches
 * the stored signature. This proves the vectors are correct and can be
 * trusted by the webhook verifier tests.
 */

describe('webhook test vectors', () => {
  it('cardTransaction signature is internally consistent', () => {
    const { verifierToken, id, timestamp, cardTransaction } = webhookTestVector;
    const key = Buffer.from(verifierToken, 'base64');
    const signedContent = `${id}.${timestamp}.${cardTransaction.body}`;
    const expected = createHmac('sha256', key).update(signedContent).digest('base64');
    expect(`v1,${expected}`).toBe(cardTransaction.signature);
  });

  it('terminalCancel signature is internally consistent', () => {
    const { verifierToken, id, timestamp, terminalCancel } = webhookTestVector;
    const key = Buffer.from(verifierToken, 'base64');
    const signedContent = `${id}.${timestamp}.${terminalCancel.body}`;
    const expected = createHmac('sha256', key).update(signedContent).digest('base64');
    expect(`v1,${expected}`).toBe(terminalCancel.signature);
  });

  it('verifierToken is valid base64', () => {
    expect(() => Buffer.from(webhookTestVector.verifierToken, 'base64')).not.toThrow();
  });
});

describe('resource fixtures', () => {
  it('customers have required fields', () => {
    for (const c of mockCustomers) {
      expect(c.id).toBeTypeOf('number');
      expect(c.customerCode).toBeTypeOf('string');
      expect(c.billingAddress?.postalCode).toBeTypeOf('string');
    }
  });

  it('invoices have required fields', () => {
    for (const inv of mockInvoices) {
      expect(inv.invoiceId).toBeTypeOf('number');
      expect(inv.invoiceNumber).toBeTypeOf('string');
      expect(['DUE', 'PAID', 'CANCELLED', 'SHIPPED', 'COMPLETED', 'REFUNDED', 'OVERDUE']).toContain(
        inv.status,
      );
    }
  });

  it('card transactions have required fields', () => {
    for (const t of mockCardTransactions) {
      expect(t.transactionId).toBeTypeOf('number');
      expect(['APPROVED', 'DECLINED']).toContain(t.status);
      expect(t.amount).toBeTypeOf('number');
    }
  });

  it('card batches have required fields', () => {
    for (const b of mockCardBatches) {
      expect(b.batchId).toBeTypeOf('number');
      expect(b.batchNumber).toBeTypeOf('number');
    }
  });

  it('payment plans and subscriptions have required fields', () => {
    for (const p of mockPaymentPlans) {
      expect(p.id).toBeTypeOf('number');
      expect(p.name).toBeTypeOf('string');
    }
    for (const s of mockSubscriptions) {
      expect(s.id).toBeTypeOf('number');
      expect(s.customerCode).toBeTypeOf('string');
    }
  });
});
