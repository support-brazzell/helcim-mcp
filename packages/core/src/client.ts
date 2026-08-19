import { HelcimHttpClient } from './http.js';
import type { HelcimClientConfig, RequestOptions, HelcimResponse } from './http.js';
import type {
  HelcimCustomer,
  ListCustomersQuery,
  HelcimInvoice,
  ListInvoicesQuery,
  HelcimCardTransaction,
  ListCardTransactionsQuery,
  HelcimCardBatch,
  ListCardBatchesQuery,
  ListPaymentPlansQuery,
  HelcimPaymentPlan,
  ListSubscriptionsQuery,
  HelcimSubscription,
  ConnectionTestResult,
} from './types.js';

/** The single source of truth for whether writes are allowed. */
export type WriteSafetyMode = 'read-only' | 'writes-enabled';

/**
 * The Helcim API client.
 *
 * SAFETY MODEL:
 * - All methods are read-only by default.
 * - Write operations (creating/updating customers or invoices, and any
 *   money-moving operation) are NOT exposed in this client at all in v1.
 *   They are intentionally excluded rather than gated behind a flag, because
 *   even a "writes enabled" environment should not let an LLM move money
 *   accidentally.
 * - If a future version adds writes, it MUST require an explicit
 *   HELCIM_ENABLE_WRITES=true environment variable AND a separate
 *   high-risk flag for financial mutations.
 *
 * A `writesEnabled` getter is provided so tools/CLI can introspect the mode,
 * but there are no write methods to call.
 */
export class HelcimClient {
  private readonly http: HelcimHttpClient;
  private readonly writesEnabled: boolean;

  constructor(config: HelcimClientConfig) {
    this.http = new HelcimHttpClient(config);
    this.writesEnabled = config.writesEnabled ?? false;
  }

  /** Whether write operations are enabled. Always false in v1. */
  get writesMode(): WriteSafetyMode {
    return this.writesEnabled ? 'writes-enabled' : 'read-only';
  }

  /** Base URL in use (useful for confirming test vs production). */
  get baseUrl(): string {
    return this.http.baseUrl;
  }

  /** Redacted token suffix for diagnostics. */
  get tokenSuffix(): string {
    return this.http.tokenSuffix;
  }

  /* ------------------------------------------------------------------ */
  /* Connection test                                                    */
  /* ------------------------------------------------------------------ */

  /** Verifies connectivity + auth against the Helcim API. */
  connectionTest(): Promise<HelcimResponse<ConnectionTestResult>> {
    return this.http.request<ConnectionTestResult>({
      method: 'GET',
      path: '/connection-test',
    });
  }

  /* ------------------------------------------------------------------ */
  /* Customers (read-only)                                              */
  /* ------------------------------------------------------------------ */

  listCustomers(query: ListCustomersQuery = {}): Promise<HelcimResponse<HelcimCustomer[]>> {
    return this.http.request<HelcimCustomer[]>({
      method: 'GET',
      path: '/customers',
      query,
    });
  }

  getCustomer(customerId: number): Promise<HelcimResponse<HelcimCustomer>> {
    return this.http.request<HelcimCustomer>({
      method: 'GET',
      path: `/customers/${customerId}`,
    });
  }

  getCustomerCards(customerId: number): Promise<HelcimResponse<unknown[]>> {
    return this.http.request<unknown[]>({
      method: 'GET',
      path: `/customers/${customerId}/cards`,
    });
  }

  /* ------------------------------------------------------------------ */
  /* Invoices (read-only)                                               */
  /* ------------------------------------------------------------------ */

  listInvoices(query: ListInvoicesQuery = {}): Promise<HelcimResponse<HelcimInvoice[]>> {
    return this.http.request<HelcimInvoice[]>({
      method: 'GET',
      path: '/invoices',
      query,
    });
  }

  getInvoice(invoiceId: number): Promise<HelcimResponse<HelcimInvoice>> {
    return this.http.request<HelcimInvoice>({
      method: 'GET',
      path: `/invoices/${invoiceId}`,
    });
  }

  /* ------------------------------------------------------------------ */
  /* Card transactions (read-only)                                      */
  /* ------------------------------------------------------------------ */

  listCardTransactions(
    query: ListCardTransactionsQuery = {},
  ): Promise<HelcimResponse<HelcimCardTransaction[]>> {
    return this.http.request<HelcimCardTransaction[]>({
      method: 'GET',
      path: '/card-transactions',
      query,
    });
  }

  getCardTransaction(transactionId: number): Promise<HelcimResponse<HelcimCardTransaction>> {
    return this.http.request<HelcimCardTransaction>({
      method: 'GET',
      path: `/card-transactions/${transactionId}`,
    });
  }

  /* ------------------------------------------------------------------ */
  /* Card batches (read-only)                                           */
  /* ------------------------------------------------------------------ */

  listCardBatches(query: ListCardBatchesQuery = {}): Promise<HelcimResponse<HelcimCardBatch[]>> {
    return this.http.request<HelcimCardBatch[]>({
      method: 'GET',
      path: '/card-batches',
      query,
    });
  }

  getCardBatch(cardBatchId: number): Promise<HelcimResponse<HelcimCardBatch>> {
    return this.http.request<HelcimCardBatch>({
      method: 'GET',
      path: `/card-batches/${cardBatchId}`,
    });
  }

  /* ------------------------------------------------------------------ */
  /* Recurring - payment plans & subscriptions (read-only, offset paging)*/
  /* ------------------------------------------------------------------ */

  listPaymentPlans(
    query: ListPaymentPlansQuery = {},
  ): Promise<HelcimResponse<HelcimPaymentPlan[]>> {
    return this.http.request<HelcimPaymentPlan[]>({
      method: 'GET',
      path: '/payment-plans',
      query,
    });
  }

  getPaymentPlan(paymentPlanId: number): Promise<HelcimResponse<HelcimPaymentPlan>> {
    return this.http.request<HelcimPaymentPlan>({
      method: 'GET',
      path: `/payment-plans/${paymentPlanId}`,
    });
  }

  listSubscriptions(
    query: ListSubscriptionsQuery = {},
  ): Promise<HelcimResponse<HelcimSubscription[]>> {
    return this.http.request<HelcimSubscription[]>({
      method: 'GET',
      path: '/subscriptions',
      query,
    });
  }

  getSubscription(subscriptionId: number): Promise<HelcimResponse<HelcimSubscription>> {
    return this.http.request<HelcimSubscription>({
      method: 'GET',
      path: `/subscriptions/${subscriptionId}`,
    });
  }
}

export type { RequestOptions, HelcimResponse };
