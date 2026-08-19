import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HelcimClient } from './client.js';
import { HelcimApiError, HelcimParseError } from './errors.js';

const TOKEN = 'hct_9f8e7d6c5b4a39281706f5e4d3c2b1a0f9e8d7c6';
const BASE = 'https://api.helcim.com/v2';

type ClientConfig = ConstructorParameters<typeof HelcimClient>[0];

function makeClient(overrides: Partial<ClientConfig> = {}): HelcimClient {
  return new HelcimClient({ apiToken: TOKEN, ...overrides });
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('write-safety', () => {
  const WRITE_VERBS =
    /^(create|update|delete|post|put|patch|remove|write|charge|refund|void|send|issue|add|edit|cancel|settle|authorize|purchase|preauth|verify)$/i;

  it('exposes no write methods on the prototype', () => {
    const methods = Object.getOwnPropertyNames(HelcimClient.prototype).filter(
      (m) => m !== 'constructor',
    );
    expect(methods.filter((m) => WRITE_VERBS.test(m))).toEqual([]);
  });

  it('exposes only read methods and introspection getters', () => {
    const methods = Object.getOwnPropertyNames(HelcimClient.prototype)
      .filter((m) => m !== 'constructor')
      .sort();
    expect(methods).toEqual([
      'baseUrl',
      'connectionTest',
      'getCardBatch',
      'getCardTransaction',
      'getCustomer',
      'getCustomerCards',
      'getInvoice',
      'getPaymentPlan',
      'getSubscription',
      'listCardBatches',
      'listCardTransactions',
      'listCustomers',
      'listInvoices',
      'listPaymentPlans',
      'listSubscriptions',
      'tokenSuffix',
      'writesMode',
    ]);
  });

  it('is read-only by default', () => {
    expect(makeClient().writesMode).toBe('read-only');
  });

  it('still exposes no write methods even when writesEnabled is passed', () => {
    const client = makeClient({ writesEnabled: true });
    const methods = Object.getOwnPropertyNames(HelcimClient.prototype);
    expect(methods.some((m) => WRITE_VERBS.test(m))).toBe(false);
    // The getter reflects the config, but there is nothing write-like to call.
    expect(client.writesMode).toBe('writes-enabled');
  });
});

describe('endpoint routing', () => {
  const CASES: Array<[string, unknown[], string]> = [
    ['connectionTest', [], '/connection-test'],
    ['listCustomers', [], '/customers'],
    ['getCustomer', [5], '/customers/5'],
    ['getCustomerCards', [5], '/customers/5/cards'],
    ['listInvoices', [], '/invoices'],
    ['getInvoice', [3], '/invoices/3'],
    ['listCardTransactions', [], '/card-transactions'],
    ['getCardTransaction', [9], '/card-transactions/9'],
    ['listCardBatches', [], '/card-batches'],
    ['getCardBatch', [2], '/card-batches/2'],
    ['listPaymentPlans', [], '/payment-plans'],
    ['getPaymentPlan', [1], '/payment-plans/1'],
    ['listSubscriptions', [], '/subscriptions'],
    ['getSubscription', [4], '/subscriptions/4'],
  ];

  it.each(CASES)('%s hits %s', async (method, args, path) => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse({}));
    const fn = (client as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method];
    await fn.call(client, ...args);
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${BASE}${path}`);
  });

  it('sends the api-token header on every request', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse({ message: 'ok' }));
    await client.connectionTest();
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)['api-token']).toBe(TOKEN);
  });
});

describe('pagination query building', () => {
  it('builds page/limit queries for customers', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse([]));
    await client.listCustomers({ page: 2, limit: 50 });
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${BASE}/customers?page=2&limit=50`);
  });

  it('drops undefined pagination fields', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse([]));
    await client.listCustomers({ page: 1, search: undefined, includeCards: undefined });
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${BASE}/customers?page=1`);
  });

  it('builds offset/limit/sortBy queries for recurring endpoints', async () => {
    const client = makeClient();
    // Fresh Response per call — a single Response body can only be read once.
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse([])));
    await client.listPaymentPlans({ offset: 10, limit: 25, sortBy: 'id.desc' });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${BASE}/payment-plans?offset=10&limit=25&sortBy=id.desc`,
    );
    await client.listSubscriptions({ offset: 0, limit: 100, sortBy: 'dateActivated.asc' });
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      `${BASE}/subscriptions?offset=0&limit=100&sortBy=dateActivated.asc`,
    );
  });

  it('builds invoice filter queries', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse([]));
    await client.listInvoices({
      page: 1,
      status: 'PAID',
      currency: 'CAD',
      withConvenienceFee: 1,
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${BASE}/invoices?page=1&status=PAID&currency=CAD&withConvenienceFee=1`,
    );
  });
});

describe('response handling through the client', () => {
  it('returns parsed data and rate-limit info', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(
      jsonResponse([{ id: 1, customerCode: 'C1' }], 200, { 'minute-limit-remaining': '99' }),
    );
    const res = await client.listCustomers();
    expect(res.data).toEqual([{ id: 1, customerCode: 'C1' }]);
    expect(res.rateLimit.minuteRemaining).toBe(99);
  });

  it('propagates normalized API errors', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse({ errors: ['Invalid API token'] }, 401));
    const err = await client.connectionTest().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimApiError);
    expect(err.code).toBe('UNAUTHORIZED');
    expect(err.status).toBe(401);
    expect(err.messages).toEqual(['Invalid API token']);
  });

  it('surfaces HelcimParseError for malformed responses', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(new Response('<html>oops</html>', { status: 200 }));
    await expect(client.listCustomers()).rejects.toBeInstanceOf(HelcimParseError);
  });
});

describe('introspection getters', () => {
  it('exposes baseUrl and masked tokenSuffix', () => {
    const client = makeClient({ baseUrl: 'https://api.helcim.test/v2' });
    expect(client.baseUrl).toBe('https://api.helcim.test/v2');
    expect(client.tokenSuffix).toBe(`••••${TOKEN.slice(-4)}`);
  });
});
