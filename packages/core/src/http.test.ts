import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HELCIM_BASE_URL, HELCIM_TEST_BASE_URL, HelcimHttpClient, toQueryString } from './http.js';
import * as redactModule from './redact.js';
import {
  HelcimApiError,
  HelcimBusinessError,
  HelcimConfigError,
  HelcimNetworkError,
  HelcimParseError,
  HelcimRateLimitError,
} from './errors.js';

const TOKEN = 'hct_9f8e7d6c5b4a39281706f5e4d3c2b1a0f9e8d7c6';
const CARD = '4111111111111111';

type ClientConfig = ConstructorParameters<typeof HelcimHttpClient>[0];

function makeClient(overrides: Partial<ClientConfig> = {}): HelcimHttpClient {
  return new HelcimHttpClient({ apiToken: TOKEN, ...overrides });
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

const silentLogger = { info: vi.fn(), warn: vi.fn() };

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('toQueryString', () => {
  it('returns an empty string for undefined/null/empty queries', () => {
    expect(toQueryString(undefined)).toBe('');
    expect(toQueryString(null as unknown as object)).toBe('');
    expect(toQueryString({})).toBe('');
  });

  it('drops undefined and null values', () => {
    expect(toQueryString({ page: 1, search: undefined, limit: null })).toBe('?page=1');
  });

  it('keeps falsy-but-valid values (0, false, empty string)', () => {
    expect(toQueryString({ page: 0, withConvenienceFee: 0, flag: false, s: '' })).toBe(
      '?page=0&withConvenienceFee=0&flag=false&s=',
    );
  });

  it('stringifies numbers and booleans', () => {
    expect(toQueryString({ limit: 50, includeCards: 'yes' })).toBe('?limit=50&includeCards=yes');
  });

  it('URL-encodes special characters', () => {
    expect(toQueryString({ search: 'a b&c=d' })).toBe('?search=a+b%26c%3Dd');
  });
});

describe('HelcimHttpClient construction', () => {
  it('throws HelcimConfigError when apiToken is missing', () => {
    expect(() => new HelcimHttpClient({ apiToken: '' })).toThrow(HelcimConfigError);
    expect(() => new HelcimHttpClient({ apiToken: '' })).toThrow(/HELCIM_API_TOKEN/);
  });

  it('defaults to the production base URL', () => {
    expect(makeClient().baseUrl).toBe(HELCIM_BASE_URL);
    expect(HELCIM_BASE_URL).toBe('https://api.helcim.com/v2');
    expect(HELCIM_TEST_BASE_URL).toBe('https://api.helcim.test/v2');
  });

  it('strips trailing slashes from a custom baseUrl', () => {
    expect(makeClient({ baseUrl: 'https://api.helcim.test/v2/' }).baseUrl).toBe(
      'https://api.helcim.test/v2',
    );
  });

  it('exposes a masked token suffix', () => {
    expect(makeClient().tokenSuffix).toBe(`••••${TOKEN.slice(-4)}`);
  });
});

describe('request basics', () => {
  it('sends auth, accept, content-type, and user-agent headers', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse([]));
    await client.request({ method: 'GET', path: '/customers' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${HELCIM_BASE_URL}/customers`);
    expect(init.method).toBe('GET');
    expect(init.headers).toMatchObject({
      'api-token': TOKEN,
      accept: 'application/json',
      'content-type': 'application/json',
      'user-agent': 'helcim-mcp/0.1.0',
    });
  });

  it('appends serialized query params to the URL', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse([]));
    await client.request({
      method: 'GET',
      path: '/customers',
      query: { page: 2, limit: 50, search: undefined, includeCards: 'yes' },
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      `${HELCIM_BASE_URL}/customers?page=2&limit=50&includeCards=yes`,
    );
  });

  it('builds offset/limit/sortBy pagination for recurring endpoints', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse([]));
    await client.request({
      method: 'GET',
      path: '/payment-plans',
      query: { offset: 10, limit: 25, sortBy: 'id.desc' },
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      `${HELCIM_BASE_URL}/payment-plans?offset=10&limit=25&sortBy=id.desc`,
    );
  });

  it('serializes request bodies as JSON', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse({}));
    await client.request({ method: 'POST', path: '/payment', body: { amount: 12.5 } });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.body).toBe(JSON.stringify({ amount: 12.5 }));
  });

  it('sends the idempotency-key header when provided', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse({}));
    const key = 'x'.repeat(30); // Helcim requires 25-36 chars
    await client.request({ method: 'POST', path: '/payment', body: {}, idempotencyKey: key });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers['idempotency-key']).toBe(key);
  });

  it('omits the idempotency-key header when not provided', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse({}));
    await client.request({ method: 'GET', path: '/customers' });
    expect(fetchMock.mock.calls[0][1].headers['idempotency-key']).toBeUndefined();
  });
});

describe('successful responses', () => {
  it('parses JSON data and rate-limit headers', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(
      jsonResponse({ message: 'ok' }, 200, {
        'minute-limit-remaining': '42',
        'hour-limit-remaining': '3000',
      }),
    );
    const res = await client.request({ method: 'GET', path: '/connection-test' });
    expect(res.data).toEqual({ message: 'ok' });
    expect(res.status).toBe(200);
    expect(res.rateLimit).toEqual({ minuteRemaining: 42, hourRemaining: 3000 });
    expect(res.headers['minute-limit-remaining']).toBe('42');
  });

  it('leaves rate-limit fields undefined when headers are missing or non-numeric', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(jsonResponse({}, 200, { 'minute-limit-remaining': 'abc' }));
    const res = await client.request({ method: 'GET', path: '/customers' });
    expect(res.rateLimit).toEqual({ minuteRemaining: undefined, hourRemaining: undefined });
  });

  it('returns undefined data for 204 No Content', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const res = await client.request({ method: 'GET', path: '/customers' });
    expect(res.data).toBeUndefined();
    expect(res.status).toBe(204);
  });

  it('returns undefined data for an empty 200 body', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(new Response('', { status: 200 }));
    const res = await client.request({ method: 'GET', path: '/customers' });
    expect(res.data).toBeUndefined();
    expect(res.status).toBe(200);
  });
});

describe('HTTP 200 does NOT mean success (strictSuccess)', () => {
  it('throws HelcimBusinessError when a 200 body carries errors and strictSuccess is set', async () => {
    const client = makeClient();
    fetchMock.mockResolvedValue(
      jsonResponse({ errors: { 'cardData[cardNumber]': 'Missing required data' } }, 200),
    );
    const err = await client
      .request({ method: 'GET', path: '/customers', strictSuccess: true })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimBusinessError);
    expect(err.code).toBe('BAD_REQUEST');
    expect(err.status).toBe(200);
    expect(err.messages).toEqual(['cardData[cardNumber]: Missing required data']);
  });

  it('returns the errors envelope as data when strictSuccess is off', async () => {
    const client = makeClient();
    const body = { errors: 'declined' };
    fetchMock.mockResolvedValue(jsonResponse(body, 200));
    const res = await client.request({ method: 'GET', path: '/customers' });
    expect(res.data).toEqual(body);
  });
});

describe('HTTP error mapping', () => {
  it.each([
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [500, 'INTERNAL'],
  ] as const)('maps HTTP %i to %s', async (status, code) => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockResolvedValue(jsonResponse({ errors: 'nope' }, status));
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimApiError);
    expect(err.code).toBe(code);
    expect(err.status).toBe(status);
    expect(err.messages).toEqual(['nope']);
  });

  it('normalizes field-map errors from a 400 response', async () => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockResolvedValue(jsonResponse({ errors: { a: 'one', b: 'two' } }, 400));
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err.code).toBe('BAD_REQUEST');
    expect(err.messages).toEqual(['a: one', 'b: two']);
    expect(err.message).toBe('a: one; b: two');
  });

  it('treats 3xx as an error', async () => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockResolvedValue(new Response('redirecting', { status: 302 }));
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimApiError);
    expect(err.status).toBe(302);
    expect(err.code).toBe('BAD_REQUEST');
  });

  it('redacts secrets from rawBody passed to errors', async () => {
    const client = makeClient({ maxRetries: 0 });
    const body = JSON.stringify({ errors: `card ${CARD} token ${TOKEN}` });
    fetchMock.mockResolvedValue(new Response(body, { status: 400 }));

    // rawBody is redacted before being handed to the error constructor
    // (HelcimError does not retain it, so verify via the redact() call).
    const redactSpy = vi.spyOn(redactModule, 'redact');
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimApiError);

    const rawBodyInput = redactSpy.mock.calls.map((c) => c[0]).find((s) => s.includes(CARD));
    expect(rawBodyInput).toBeDefined();
    const redacted = redactModule.redact(rawBodyInput as string);
    expect(redacted).not.toContain(CARD);
    expect(redacted).not.toContain(TOKEN);
    expect(redacted).toContain('<redacted-card>');
    expect(redacted).toContain('<redacted-token>');
    redactSpy.mockRestore();
  });

  it('populates request context and response headers on errors', async () => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockResolvedValue(
      jsonResponse({ errors: 'denied' }, 403, { 'x-request-id': 'req_123' }),
    );
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err.request).toEqual({
      method: 'GET',
      url: `${HELCIM_BASE_URL}/customers`,
    });
    expect(err.responseHeaders['x-request-id']).toBe('req_123');
  });

  it('does NOT retry on 5xx API errors', async () => {
    const client = makeClient({ maxRetries: 2 });
    fetchMock.mockResolvedValue(jsonResponse({ errors: 'boom' }, 500));
    await expect(client.request({ method: 'GET', path: '/customers' })).rejects.toMatchObject({
      code: 'INTERNAL',
      status: 500,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('rate limiting (429)', () => {
  it('throws HelcimRateLimitError with retry guidance when retries are exhausted', async () => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockResolvedValue(
      jsonResponse({ errors: 'Too many requests' }, 429, {
        'retry-after': '5',
        'minute-limit-remaining': '0',
        'hour-limit-remaining': '12',
      }),
    );
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimRateLimitError);
    expect(err.code).toBe('TOO_MANY_REQUESTS');
    expect(err.status).toBe(429);
    expect(err.retryAfterSeconds).toBe(5);
    expect(err.messages).toEqual(['Too many requests']);
    expect(err.message).toContain('minute-limit-remaining=0');
    expect(err.message).toContain('hour-limit-remaining=12');
  });

  it('retries on 429 and succeeds on the next attempt', async () => {
    const client = makeClient({ logger: silentLogger });
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ errors: 'rate limited' }, 429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(jsonResponse([{ id: 1 }]));
    const res = await client.request<unknown[]>({ method: 'GET', path: '/customers' });
    expect(res.data).toEqual([{ id: 1 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('network errors and timeouts', () => {
  it('maps fetch rejections to HelcimNetworkError (NETWORK)', async () => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimNetworkError);
    expect(err.code).toBe('NETWORK');
    expect(err.message).toContain('fetch failed');
  });

  it('retries on network errors and succeeds', async () => {
    const client = makeClient({ maxRetries: 1, logger: silentLogger });
    fetchMock
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    const res = await client.request({ method: 'GET', path: '/connection-test' });
    expect(res.data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up after maxRetries and surfaces the last network error', async () => {
    const client = makeClient({ maxRetries: 1, logger: silentLogger });
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(client.request({ method: 'GET', path: '/customers' })).rejects.toBeInstanceOf(
      HelcimNetworkError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('maps aborts to HelcimNetworkError (TIMEOUT)', async () => {
    const client = makeClient({ timeoutMs: 50, maxRetries: 0 });
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimNetworkError);
    expect(err.code).toBe('TIMEOUT');
    expect(err.message).toContain('timed out');
  });

  it('maps body-read failures to HelcimNetworkError', async () => {
    const client = makeClient({ maxRetries: 0 });
    const res = new Response('{}', { status: 200 });
    vi.spyOn(res, 'text').mockRejectedValue(new Error('stream error'));
    fetchMock.mockResolvedValue(res);
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimNetworkError);
    expect(err.code).toBe('NETWORK');
  });
});

describe('malformed responses', () => {
  it('throws HelcimParseError for non-JSON 200 bodies', async () => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockResolvedValue(new Response('<html>error page</html>', { status: 200 }));
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimParseError);
    expect(err.code).toBe('PARSE');
    expect(err.status).toBe(200);
    expect(err.message).toContain('non-JSON');
  });

  it('throws HelcimParseError when a 200 body parses to null', async () => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockResolvedValue(new Response('null', { status: 200 }));
    await expect(client.request({ method: 'GET', path: '/customers' })).rejects.toBeInstanceOf(
      HelcimParseError,
    );
  });

  it('redacts secrets from the parse-error message snippet', async () => {
    const client = makeClient({ maxRetries: 0 });
    fetchMock.mockResolvedValue(new Response(`<html>card ${CARD} leaked</html>`, { status: 200 }));
    const err = await client
      .request({ method: 'GET', path: '/customers' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelcimParseError);
    expect(err.message).not.toContain(CARD);
    expect(err.message).toContain('<redacted-card>');
  });
});

describe('debug logging', () => {
  it('logs redacted URLs in debug mode', async () => {
    const info = vi.fn();
    const warn = vi.fn();
    const client = makeClient({ debug: true, logger: { info, warn } });
    fetchMock.mockResolvedValue(jsonResponse({}));
    await client.request({ method: 'GET', path: '/customers', query: { search: TOKEN } });
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toContain('<redacted-token>');
    expect(info.mock.calls[0][0]).not.toContain(TOKEN);
  });
});
