import { describe, expect, it } from 'vitest';
import {
  HelcimApiError,
  HelcimBusinessError,
  HelcimConfigError,
  HelcimError,
  HelcimNetworkError,
  HelcimParseError,
  HelcimRateLimitError,
  HelcimSafetyError,
  formatHelcimError,
  normalizeErrors,
  statusToErrorCode,
} from './errors.js';

describe('statusToErrorCode', () => {
  it.each([
    [400, 'BAD_REQUEST'],
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [405, 'METHOD_NOT_ALLOWED'],
    [409, 'CONFLICT'],
    [429, 'TOO_MANY_REQUESTS'],
    [500, 'INTERNAL'],
    [522, 'SERVICE_UNAVAILABLE'],
  ] as const)('maps HTTP %i to %s', (status, code) => {
    expect(statusToErrorCode(status)).toBe(code);
  });

  it('maps any other 5xx to INTERNAL', () => {
    expect(statusToErrorCode(502)).toBe('INTERNAL');
    expect(statusToErrorCode(503)).toBe('INTERNAL');
    expect(statusToErrorCode(599)).toBe('INTERNAL');
  });

  it('falls back to BAD_REQUEST for unknown statuses', () => {
    expect(statusToErrorCode(418)).toBe('BAD_REQUEST');
    expect(statusToErrorCode(299)).toBe('BAD_REQUEST');
    expect(statusToErrorCode(0)).toBe('BAD_REQUEST');
  });
});

describe('normalizeErrors', () => {
  it('returns [] for undefined/null errors', () => {
    expect(normalizeErrors(undefined)).toEqual([]);
    expect(normalizeErrors(null as unknown as undefined)).toEqual([]);
  });

  it('wraps a plain string error', () => {
    expect(normalizeErrors('Invalid API token')).toEqual(['Invalid API token']);
  });

  it('filters non-string entries out of arrays', () => {
    expect(normalizeErrors(['a', 123, 'b'] as unknown as string[])).toEqual(['a', 'b']);
  });

  it('flattens field-keyed maps into "field: message" entries', () => {
    expect(
      normalizeErrors({
        'cardData[cardNumber]': 'Missing required data',
        'cardData[cardExpiry]': 'Invalid expiry',
      }),
    ).toEqual([
      'cardData[cardNumber]: Missing required data',
      'cardData[cardExpiry]: Invalid expiry',
    ]);
  });

  it('falls back to the bare field name for non-string map values', () => {
    expect(normalizeErrors({ field: 42 } as unknown as Record<string, string>)).toEqual(['field']);
  });
});

describe('formatHelcimError', () => {
  it('returns the string error verbatim', () => {
    expect(formatHelcimError({ errors: 'Card declined' }, 400)).toBe('Card declined');
  });

  it('joins array errors with "; "', () => {
    expect(formatHelcimError({ errors: ['one', 'two'] }, 400)).toBe('one; two');
  });

  it('joins map errors as "field: message"', () => {
    expect(formatHelcimError({ errors: { a: '1', b: '2' } }, 400)).toBe('a: 1; b: 2');
  });

  it('falls back to a generic message when there is no errors field', () => {
    expect(formatHelcimError({ message: 'boom' }, 500)).toBe('Helcim API error (HTTP 500)');
    expect(formatHelcimError('plain text', 500)).toBe('Helcim API error (HTTP 500)');
    expect(formatHelcimError(undefined, 500)).toBe('Helcim API error (HTTP 500)');
  });
});

describe('HelcimError hierarchy', () => {
  it('normalizes errors and preserves metadata on the error object', () => {
    const err = new HelcimApiError('Card declined', {
      code: 'BAD_REQUEST',
      status: 400,
      errors: { 'cardData[cardNumber]': 'Missing required data' },
      rawBody: '{"errors":{...}}',
      request: { method: 'POST', url: 'https://api.helcim.com/v2/payment' },
      responseHeaders: { 'x-request-id': 'abc' },
    });
    expect(err).toBeInstanceOf(HelcimError);
    expect(err.name).toBe('HelcimApiError');
    expect(err.code).toBe('BAD_REQUEST');
    expect(err.status).toBe(400);
    expect(err.messages).toEqual(['cardData[cardNumber]: Missing required data']);
    // The original errors object is preserved as-is (never mutated).
    expect(err.errors).toEqual({ 'cardData[cardNumber]': 'Missing required data' });
    expect(err.request).toEqual({ method: 'POST', url: 'https://api.helcim.com/v2/payment' });
    expect(err.responseHeaders).toEqual({ 'x-request-id': 'abc' });
  });

  it('attaches cause when provided and leaves it undefined otherwise', () => {
    const cause = new Error('boom');
    const withCause = new HelcimNetworkError('network down', { code: 'NETWORK', cause });
    expect(withCause.cause).toBe(cause);

    const withoutCause = new HelcimApiError('x', { code: 'BAD_REQUEST' });
    expect(withoutCause.cause).toBeUndefined();
  });

  it('exposes the full subclass hierarchy', () => {
    expect(new HelcimApiError('x', { code: 'BAD_REQUEST' })).toBeInstanceOf(HelcimError);
    expect(new HelcimBusinessError('x', { code: 'BAD_REQUEST' })).toBeInstanceOf(HelcimError);
    expect(new HelcimNetworkError('x', { code: 'NETWORK' })).toBeInstanceOf(HelcimError);
    expect(new HelcimParseError('x', { code: 'PARSE' })).toBeInstanceOf(HelcimError);
    expect(new HelcimConfigError('x', { code: 'INVALID_CONFIG' })).toBeInstanceOf(HelcimError);
    expect(new HelcimSafetyError('x', { code: 'SAFETY_BLOCKED' })).toBeInstanceOf(HelcimError);
    expect(new HelcimRateLimitError('x', { code: 'TOO_MANY_REQUESTS' })).toBeInstanceOf(
      HelcimError,
    );
  });

  it('sets the correct .name on each subclass', () => {
    expect(new HelcimApiError('x', { code: 'BAD_REQUEST' }).name).toBe('HelcimApiError');
    expect(new HelcimBusinessError('x', { code: 'BAD_REQUEST' }).name).toBe('HelcimBusinessError');
    expect(new HelcimNetworkError('x', { code: 'NETWORK' }).name).toBe('HelcimNetworkError');
    expect(new HelcimParseError('x', { code: 'PARSE' }).name).toBe('HelcimParseError');
    expect(new HelcimConfigError('x', { code: 'INVALID_CONFIG' }).name).toBe('HelcimConfigError');
    expect(new HelcimSafetyError('x', { code: 'SAFETY_BLOCKED' }).name).toBe('HelcimSafetyError');
    expect(new HelcimRateLimitError('x', { code: 'TOO_MANY_REQUESTS' }).name).toBe(
      'HelcimRateLimitError',
    );
  });

  it('HelcimRateLimitError carries retry guidance and its own name', () => {
    const err = new HelcimRateLimitError('rate limited', {
      code: 'TOO_MANY_REQUESTS',
      status: 429,
      retryAfterSeconds: 3,
    });
    expect(err.name).toBe('HelcimRateLimitError');
    expect(err.retryAfterSeconds).toBe(3);
    expect(err.status).toBe(429);
    expect(err.code).toBe('TOO_MANY_REQUESTS');
  });
});
