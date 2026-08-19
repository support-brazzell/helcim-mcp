/**
 * Deterministic mock Helcim API responses and webhook test vectors.
 *
 * These fixtures are synthetic - they never contain real merchant or
 * customer data. They are shaped from the official Helcim OpenAPI contract
 * (API v2.2.0) so tests exercise realistic payload shapes.
 */

import type {
  HelcimCustomer,
  HelcimInvoice,
  HelcimCardTransaction,
  HelcimCardBatch,
  HelcimPaymentPlan,
  HelcimSubscription,
} from '@helcim-mcp/core';

export const mockCustomers: HelcimCustomer[] = [
  {
    id: 2488717,
    customerCode: 'CST1000',
    businessName: 'Acme Widgets Ltd',
    contactName: 'John Smith',
    cellPhone: '403-555-0100',
    billingAddress: {
      name: 'John Smith',
      street1: '21 Jump Street',
      city: 'Calgary',
      province: 'AB',
      country: 'CAN',
      postalCode: 'H0H0H0',
    },
  },
  {
    id: 2488718,
    customerCode: 'CST1001',
    businessName: 'Maple Leaf Manufacturing',
    contactName: 'Jane Doe',
    cellPhone: '514-555-0101',
    billingAddress: {
      name: 'Jane Doe',
      street1: '100 King St W',
      city: 'Toronto',
      province: 'ON',
      country: 'CAN',
      postalCode: 'M5X1A1',
    },
  },
];

export const mockInvoices: HelcimInvoice[] = [
  {
    invoiceId: 28658838,
    invoiceNumber: 'INV1000',
    token: '4e71b0b71b032e8bd95097',
    type: 'INVOICE',
    status: 'DUE',
    currency: 'CAD',
    customerId: 2488717,
    lineItems: [{ description: 'Red Hat', quantity: 10.5, price: 10.55, sku: 'ITM1434' }],
  },
  {
    invoiceId: 28658839,
    invoiceNumber: 'INV1001',
    token: '5f82c1c82c143f9ec06108',
    type: 'INVOICE',
    status: 'PAID',
    currency: 'USD',
    customerId: 2488718,
    lineItems: [{ description: 'Blue Widget', quantity: 3, price: 49.99, sku: 'ITM9901' }],
  },
];

export const mockCardTransactions: HelcimCardTransaction[] = [
  {
    transactionId: 25557533,
    cardBatchId: 3559552,
    dateCreated: '2024-05-13 12:49:06',
    status: 'APPROVED',
    user: 'Helcim System',
    type: 'purchase',
    amount: 100.99,
    currency: 'CAD',
    avsResponse: 'X',
    cvvResponse: '',
    cardType: 'MC',
    approvalCode: 'T7E8ST',
    cardToken: '2f7c46a9aa15c52da72380',
    cardNumber: '5454545454',
    cardHolderName: 'John Smith',
    customerCode: 'CST1000',
    invoiceNumber: 'INV1000',
    warning: '',
  },
  {
    transactionId: 25557534,
    cardBatchId: 3559553,
    dateCreated: '2024-05-14 09:12:22',
    status: 'DECLINED',
    user: 'Helcim System',
    type: 'purchase',
    amount: 250.0,
    currency: 'CAD',
    avsResponse: 'Z',
    cvvResponse: 'N',
    cardType: 'VI',
    cardHolderName: 'Jane Doe',
    customerCode: 'CST1001',
    invoiceNumber: 'INV1002',
    warning: '',
  },
];

export const mockCardBatches: HelcimCardBatch[] = [
  {
    batchId: 3559552,
    batchNumber: 18900,
    terminalId: 180000,
    dateCreated: '2024-05-13 12:49:06',
    dateUpdated: '2024-05-13 12:49:06',
    isSettled: false,
    total: 100.99,
  },
];

export const mockPaymentPlans: HelcimPaymentPlan[] = [
  {
    id: 1,
    name: 'Monthly Plan',
    type: 'recurring',
    status: 'ACTIVE',
    currency: 'CAD',
    setupAmount: 0,
    recurringAmount: 29.99,
    billingPeriod: 'MONTH',
    billingPeriodIncrements: 1,
    termType: 'ONGOING',
  },
];

export const mockSubscriptions: HelcimSubscription[] = [
  {
    id: 42,
    paymentPlanId: 1,
    customerCode: 'CST1000',
    status: 'ACTIVE',
    recurringAmount: 29.99,
    setupAmount: 0,
    dateActivated: '2024-05-13 12:49:06',
    timesBilled: 1,
    hasFailedPayments: false,
  },
];

/* ------------------------------------------------------------------ */
/* Webhook test vectors (deterministic, synthetic)                     */
/* ------------------------------------------------------------------ */

export const webhookTestVector = {
  verifierToken: 'aGF2ZSBhIG5pY2UgZGF5', // base64("have a nice day")
  id: 'msg_test_1234567890',
  timestamp: '1716412291',
  cardTransaction: {
    body: '{"id":"25764674","type":"cardTransaction"}',
    signature: 'v1,Gfq9br5h00sbXdSgF/uxxiEsGPrmt4uzZYUyKMBJDgk=',
  },
  terminalCancel: {
    body: '{"data":{"cancelledAt":"2026-01-14T18:38:18Z","currency":"CAD","customerCode":"","deviceCode":"NBL7","invoiceNumber":"","transactionAmount":1},"type":"terminalCancel"}',
    signature: 'v1,8CI3ssx6TycEeRD0TH6/0wV5P34wpUbVw2HnNNOCj+U=',
  },
};
