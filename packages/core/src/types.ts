/**
 * Helcim API resource types.
 *
 * These mirror the official Helcim OpenAPI contract (devdocs.helcim.com),
 * API version 2.2.0. Field names, types, enums, and descriptions are taken
 * directly from the published reference so the client stays accurate to the
 * real API rather than assumptions.
 *
 * Read-only types used by Phase 1 are exhaustive; mutation request types are
 * intentionally minimal because write operations are disabled by default.
 */

/* ------------------------------------------------------------------ */
/* Addresses / shared                                                 */
/* ------------------------------------------------------------------ */

export interface HelcimAddress {
  /** Recipient's name or business name. */
  name: string;
  /** Primary street address. */
  street1: string;
  /** Additional address details (unit, suite, etc.). */
  street2?: string;
  city?: string;
  /** Two-letter province/state code (e.g. AB, BC, CA). Required if country is CAN/USA. */
  province?: string;
  /** Three-letter ISO 3166-1 alpha-3 country code (e.g. CAN, USA). */
  country?: string;
  postalCode: string;
  phone?: string;
  email?: string;
}

/* ------------------------------------------------------------------ */
/* Customers                                                          */
/* ------------------------------------------------------------------ */

export interface HelcimCard {
  cardHolderName?: string;
  /** First-6 Last-4 of the card. */
  cardF6L4?: string;
  cardToken?: string;
}

export interface HelcimCustomer {
  id: number;
  customerCode: string;
  businessName?: string;
  contactName?: string;
  cellPhone?: string;
  billingAddress?: HelcimAddress;
  shippingAddress?: HelcimAddress;
  /** Array of cards stored in the vault associated with this customer. */
  cards?: HelcimCard[];
}

export interface ListCustomersQuery {
  /** Partial match on contactName, businessName, customerCode, city, phone, email (only one query field per request). */
  search?: string;
  /** Existing customer code (only one query field per request). */
  customerCode?: string;
  /** Max objects per request. Maximum 100. Default 100. */
  limit?: number;
  /** Page number of results. */
  page?: number;
  /** `yes` to return all available cards for retrieved customers. */
  includeCards?: 'yes';
}

/* ------------------------------------------------------------------ */
/* Invoices                                                           */
/* ------------------------------------------------------------------ */

export type HelcimInvoiceStatus =
  | 'CANCELLED'
  | 'DUE'
  | 'PAID'
  | 'SHIPPED'
  | 'COMPLETED'
  | 'REFUNDED'
  | 'APP'
  | 'IN_PROGRESS'
  | 'OVERDUE'
  | 'FOR_APPROVAL'
  | 'APPROVED';

export type HelcimInvoiceType =
  | 'ESTIMATE'
  | 'QUOTE'
  | 'ORDER'
  | 'PURCHASE_ORDER'
  | 'INVOICE'
  | 'STATEMENT'
  | 'REGISTRATION'
  | 'CREDIT';

export interface HelcimLineItem {
  description: string;
  /** Up to 2 decimal places. */
  quantity: number;
  /** Unit price before tax or discounts. */
  price: number;
  taxAmount?: number;
  discountAmount?: number;
  sku?: string;
}

export interface HelcimOrderField {
  displayName?: string;
  value?: string;
}

export interface HelcimInvoice {
  invoiceId: number;
  invoiceNumber: string;
  /** System-generated token to reference the invoice (used for online view). */
  token: string;
  type: HelcimInvoiceType;
  status: HelcimInvoiceStatus;
  currency: 'CAD' | 'USD';
  customerId: number;
  billingAddress?: HelcimAddress;
  shipping?: unknown;
  pickup?: unknown;
  lineItems?: HelcimLineItem[];
  orderFields?: HelcimOrderField[];
  [key: string]: unknown;
}

export interface ListInvoicesQuery {
  /** Page number (minimum 1). */
  page?: number;
  /** Created on or after this date/time. Format YYYY-MM-DD or YYYY-MM-DD HH:MM:SS. */
  dateStart?: string;
  /** Created on or before this date/time. */
  dateEnd?: string;
  /** Exact invoice number (case-insensitive). */
  invoiceNumber?: string;
  customerId?: string;
  status?: HelcimInvoiceStatus;
  type?: HelcimInvoiceType;
  currency?: 'CAD' | 'USD';
  /** 1 to include convenience fee. */
  withConvenienceFee?: 0 | 1;
  /** 1 to include orderFields array. */
  withOrderFields?: 0 | 1;
  /** Filter by whether convenience fee is enabled (1/0). */
  convenienceFeeEnabled?: 0 | 1;
}

/* ------------------------------------------------------------------ */
/* Card transactions                                                  */
/* ------------------------------------------------------------------ */

export type HelcimCardTransactionType = 'purchase' | 'preauth' | 'verify';

export interface HelcimCardTransaction {
  /** Transaction id. */
  transactionId: number;
  /** Id of associated card batch. */
  cardBatchId: number;
  /** Date (Mountain Time) the transaction was created. */
  dateCreated: string;
  /** APPROVED | DECLINED. */
  status: 'APPROVED' | 'DECLINED';
  /** Full name of the user who processed the transaction. */
  user: string;
  /** purchase | preauth | verify. */
  type: HelcimCardTransactionType;
  amount: number;
  currency: string;
  avsResponse?: string;
  cvvResponse?: string;
  /** Abbreviated card issuer (VI, MC, AX, DI, DCI, JCB, UP, MR, ...). */
  cardType?: string;
  approvalCode?: string;
  cardToken?: string;
  /** First-6 Last-4 of the card number. */
  cardNumber?: string;
  cardHolderName?: string;
  customerCode?: string;
  invoiceNumber?: string;
  warning?: string;
  [key: string]: unknown;
}

export interface ListCardTransactionsQuery {
  /** Filters transactions created from this date (Mountain Time). */
  dateFrom?: string;
  /** Filters transactions created until this date (Mountain Time). */
  dateTo?: string;
  search?: string;
  customerCode?: string;
  invoiceNumber?: string;
  cardToken?: string;
  cardBatchId?: number;
  /** Max objects per request. Maximum 1000. Default 1000. */
  limit?: number;
  page?: number;
}

/* ------------------------------------------------------------------ */
/* Card batches                                                       */
/* ------------------------------------------------------------------ */

export interface HelcimCardBatch {
  batchId?: number;
  dateCreated?: string;
  dateUpdated?: string;
  dateSettled?: string;
  isSettled?: boolean;
  batchNumber?: number;
  terminalId?: number;
  total?: number;
  [key: string]: unknown;
}

export interface ListCardBatchesQuery {
  /** The batch number (not batch ID). */
  batchNumber?: number;
  terminalId?: number;
  collectStats?: boolean;
}

/* ------------------------------------------------------------------ */
/* Recurring: payment plans & subscriptions (offset/limit pagination)  */
/* ------------------------------------------------------------------ */

export type HelcimRecurringSortOrder = 'asc' | 'desc';

export interface HelcimRecurringPagination {
  /** Sorting preference: `PARAMETER.asc` or `PARAMETER.desc`. */
  sortBy?: string;
  limit?: number;
  /** Starting index (inclusive). Default 0. */
  offset?: number;
}

export interface HelcimPaymentPlan extends HelcimRecurringPagination {
  id?: number;
  name?: string;
  type?: string;
  status?: string;
  currency?: string;
  setupAmount?: number;
  recurringAmount?: number;
  billingPeriod?: string;
  billingPeriodIncrements?: number;
  dateBilling?: string;
  termType?: string;
  freeTrialPeriod?: number;
  taxType?: string;
  taxCalculation?: string;
  paymentMethod?: string;
  addOnId?: number;
  [key: string]: unknown;
}

export interface ListPaymentPlansQuery extends HelcimRecurringPagination {
  id?: number;
  name?: string;
  type?: string;
  status?: string;
  currency?: string;
  setupAmount?: number;
  recurringAmount?: number;
  billingPeriod?: string;
  billingPeriodIncrements?: number;
  dateBilling?: string;
  termType?: string;
  freeTrialPeriod?: number;
  taxType?: string;
  taxCalculation?: string;
  paymentMethod?: string;
  addOnId?: number;
}

export interface HelcimSubscription extends HelcimRecurringPagination {
  id?: number;
  dateActivated?: string;
  dateBilling?: string;
  status?: string;
  paymentPlanId?: number;
  customerCode?: string;
  timesBilled?: number;
  setupAmount?: number;
  recurringAmount?: number;
  freeTrialPeriod?: number;
  maxCycles?: number;
  hasFailedPayments?: boolean;
  addOnId?: number;
  [key: string]: unknown;
}

export interface ListSubscriptionsQuery extends HelcimRecurringPagination {
  id?: number;
  dateActivated?: string;
  dateBilling?: string;
  status?: string;
  paymentPlanId?: number;
  customerCode?: string;
  timesBilled?: number;
  setupAmount?: number;
  recurringAmount?: number;
  freeTrialPeriod?: number;
  maxCycles?: number;
  hasFailedPayments?: boolean;
  addOnId?: number;
}

/* ------------------------------------------------------------------ */
/* Connection test                                                    */
/* ------------------------------------------------------------------ */

export interface ConnectionTestResult {
  message: string;
}

/* ------------------------------------------------------------------ */
/* Generic error response                                             */
/* ------------------------------------------------------------------ */

/**
 * The Helcim API returns an `errors` object that may be a plain string, a
 * field-keyed map, or an array of strings depending on the endpoint.
 */
export type HelcimErrors = string | string[] | Record<string, string>;

/** The standard failure envelope returned by Helcim endpoints. */
export interface HelcimErrorResponse {
  errors: HelcimErrors;
}
