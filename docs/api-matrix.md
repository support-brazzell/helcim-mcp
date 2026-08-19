# Supported Tools & API Matrix

This document maps the MCP tools and core client methods to the current Helcim
API endpoints (API version 2.2.0, per the official OpenAPI contract at
https://devdocs.helcim.com/).

## MCP tools

| MCP tool                 | Helcim endpoint           | Method | Read-only |
| ------------------------ | ------------------------- | ------ | --------- |
| `connection_test`        | `/connection-test`        | GET    | ✅        |
| `list_customers`         | `/customers`              | GET    | ✅        |
| `get_customer`           | `/customers/{id}`         | GET    | ✅        |
| `list_invoices`          | `/invoices`               | GET    | ✅        |
| `get_invoice`            | `/invoices/{id}`          | GET    | ✅        |
| `list_card_transactions` | `/card-transactions`      | GET    | ✅        |
| `get_card_transaction`   | `/card-transactions/{id}` | GET    | ✅        |
| `list_card_batches`      | `/card-batches`           | GET    | ✅        |
| `get_card_batch`         | `/card-batches/{id}`      | GET    | ✅        |
| `list_payment_plans`     | `/payment-plans`          | GET    | ✅        |
| `get_payment_plan`       | `/payment-plans/{id}`     | GET    | ✅        |
| `list_subscriptions`     | `/subscriptions`          | GET    | ✅        |
| `get_subscription`       | `/subscriptions/{id}`     | GET    | ✅        |

**All 13 tools are read-only.** There are no write or money-moving tools.

## Core client methods

| Method                   | Helcim endpoint           | Read-only |
| ------------------------ | ------------------------- | --------- |
| `connectionTest()`       | `/connection-test`        | ✅        |
| `listCustomers()`        | `/customers`              | ✅        |
| `getCustomer(id)`        | `/customers/{id}`         | ✅        |
| `getCustomerCards(id)`   | `/customers/{id}/cards`   | ✅        |
| `listInvoices()`         | `/invoices`               | ✅        |
| `getInvoice(id)`         | `/invoices/{id}`          | ✅        |
| `listCardTransactions()` | `/card-transactions`      | ✅        |
| `getCardTransaction(id)` | `/card-transactions/{id}` | ✅        |
| `listCardBatches()`      | `/card-batches`           | ✅        |
| `getCardBatch(id)`       | `/card-batches/{id}`      | ✅        |
| `listPaymentPlans()`     | `/payment-plans`          | ✅        |
| `getPaymentPlan(id)`     | `/payment-plans/{id}`     | ✅        |
| `listSubscriptions()`    | `/subscriptions`          | ✅        |
| `getSubscription(id)`    | `/subscriptions/{id}`     | ✅        |

## Deliberately NOT implemented (v1)

These Helcim endpoints are intentionally excluded. They are either
money-moving or write operations, and the project's read-only-by-default
safety model forbids them:

| Endpoint                                                                               | Reason excluded                              |
| -------------------------------------------------------------------------------------- | -------------------------------------------- |
| `/purchase`, `/preauth`, `/capture`, `/verify`, `/refund`, `/reverse`, `/withdraw`     | Money-moving (Payment API).                  |
| `/card-batches/{id}/settle`                                                            | Money-moving (batch settlement).             |
| `/ach-withdraw`, `/ach-refund`, `/ach-void`, `/ach-cancel`, `/ach-batches/{id}/settle` | Money-moving (ACH).                          |
| `POST /customers`, `PUT /customers/{id}`                                               | Write (create/update customer).              |
| `POST /invoices`, `PUT /invoices/{id}`                                                 | Write (create/update invoice).               |
| `POST /payment-plans`, `PATCH /payment-plans`, `DELETE /payment-plans/{id}`            | Write (recurring).                           |
| `POST /subscriptions`, `PATCH /subscriptions`, `DELETE /subscriptions/{id}`            | Write (recurring).                           |
| `POST /subscriptions/{id}/payments/{id}`                                               | Money-moving (process subscription payment). |
| `DELETE /customers/{id}/cards/{id}`                                                    | Write (delete card).                         |

If a future version adds write operations, they will require an explicit
`HELCIM_ENABLE_WRITES=true` environment variable AND a separate high-risk
feature flag for financial mutations, with strong documentation and tests.

## Pagination semantics

Helcim uses two different pagination styles depending on the resource:

| Resource          | Pagination style              |
| ----------------- | ----------------------------- |
| Customers         | `page` + `limit` (max 100)    |
| Invoices          | `page` (min 1)                |
| Card transactions | `page` + `limit` (max 1000)   |
| Card batches      | `batchNumber` / `terminalId`  |
| Payment plans     | `offset` + `limit` + `sortBy` |
| Subscriptions     | `offset` + `limit` + `sortBy` |

The client passes query parameters through verbatim, so callers must use the
correct style for each resource.

## Rate limits

Helcim enforces (per merchant account, aggregated across API Access
Configurations):

- **5** concurrent calls.
- **100** calls per minute.
- **3000** calls per hour.

The client reads `minute-limit-remaining` and `hour-limit-remaining` headers
and retries on 429 with backoff.
