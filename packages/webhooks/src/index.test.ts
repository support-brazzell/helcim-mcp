import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { HelcimWebhookError, HelcimWebhookVerifier } from './index.js';
import { webhookTestVector } from '@helcim-mcp/fixtures';

/**
 * Deterministic vectors from @helcim-mcp/fixtures. The vector timestamp is
 * fixed (1716412291), so tests pin the system clock relative to it with fake
 * timers, which lets replay protection be exercised deterministically.
 */
const VECTOR = webhookTestVector;
const VECTOR_TS_MS = Number.parseInt(VECTOR.timestamp, 10) * 1000;
const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000;

/** Recompute a Helcim signature exactly as the verifier expects it. */
function sign(
  body: string,
  opts: { id?: string; timestamp?: string; token?: string; version?: string } = {},
): string {
  const id = opts.id ?? VECTOR.id;
  const timestamp = opts.timestamp ?? VECTOR.timestamp;
  const token = opts.token ?? VECTOR.verifierToken;
  const version = opts.version ?? 'v1';
  const key = Buffer.from(token, 'base64');
  const signedContent = `${id}.${timestamp}.${body}`;
  const signature = createHmac('sha256', key).update(signedContent).digest('base64');
  return `${version},${signature}`;
}

function makeHeaders(
  overrides: Record<string, string | string[] | undefined> = {},
): Record<string, string | string[] | undefined> {
  return {
    'webhook-signature': VECTOR.cardTransaction.signature,
    'webhook-timestamp': VECTOR.timestamp,
    'webhook-id': VECTOR.id,
    ...overrides,
  };
}

/** Run fn, assert it throws a HelcimWebhookError, and return the error. */
function captureError(fn: () => unknown): HelcimWebhookError {
  try {
    fn();
  } catch (err) {
    if (err instanceof HelcimWebhookError) return err;
    throw new Error(`Expected HelcimWebhookError, got: ${String(err)}`);
  }
  throw new Error('Expected verify() to throw, but it did not');
}

describe('HelcimWebhookVerifier', () => {
  let verifier: HelcimWebhookVerifier;

  beforeEach(() => {
    verifier = new HelcimWebhookVerifier(VECTOR.verifierToken);
    // Pin the clock 60s after the vector timestamp (well within the default
    // 5-minute max age) so valid-signature tests exercise the real path.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(VECTOR_TS_MS + 60_000));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('valid signature verification', () => {
    it('accepts a valid cardTransaction webhook', () => {
      const result = verifier.verify(makeHeaders(), VECTOR.cardTransaction.body);

      expect(result.event.type).toBe('cardTransaction');
      expect(result.event.id).toBe('25764674');
      expect(result.id).toBe(VECTOR.id);
      expect(result.timestamp).toBe(Number.parseInt(VECTOR.timestamp, 10));
      expect(result.matchedVersion).toBe('v1');
      expect(result.rawBody).toBe(VECTOR.cardTransaction.body);
    });

    it('accepts a valid terminalCancel webhook and parses its typed data', () => {
      const result = verifier.verify(
        makeHeaders({ 'webhook-signature': VECTOR.terminalCancel.signature }),
        VECTOR.terminalCancel.body,
      );

      expect(result.event.type).toBe('terminalCancel');
      const data = result.event.data as {
        cancelledAt: string;
        currency: string;
        transactionAmount: number;
      };
      expect(data.cancelledAt).toBe('2026-01-14T18:38:18Z');
      expect(data.currency).toBe('CAD');
      expect(data.transactionAmount).toBe(1);
      expect(result.matchedVersion).toBe('v1');
    });

    it('accepts a Buffer body', () => {
      const result = verifier.verify(makeHeaders(), Buffer.from(VECTOR.cardTransaction.body));

      expect(result.event.type).toBe('cardTransaction');
      expect(result.rawBody).toBe(VECTOR.cardTransaction.body);
    });

    it('accepts header values supplied as arrays', () => {
      const headers = makeHeaders({
        'webhook-signature': [VECTOR.cardTransaction.signature],
        'webhook-timestamp': [VECTOR.timestamp],
        'webhook-id': [VECTOR.id],
      });

      const result = verifier.verify(headers, VECTOR.cardTransaction.body);
      expect(result.event.type).toBe('cardTransaction');
    });

    it('accepts lowercase header names', () => {
      const headers = {
        'webhook-signature': VECTOR.cardTransaction.signature,
        'webhook-timestamp': VECTOR.timestamp,
        'webhook-id': VECTOR.id,
      };

      const result = verifier.verify(headers, VECTOR.cardTransaction.body);
      expect(result.event.type).toBe('cardTransaction');
    });

    it('accepts a webhook exactly at the maxAge boundary (not older than maxAgeMs)', () => {
      vi.setSystemTime(new Date(VECTOR_TS_MS + DEFAULT_MAX_AGE_MS));

      const result = verifier.verify(makeHeaders(), VECTOR.cardTransaction.body);
      expect(result.event.type).toBe('cardTransaction');
    });
  });

  describe('signature tampering', () => {
    it('rejects a tampered body', () => {
      const tampered = VECTOR.cardTransaction.body.replace('25764674', '99999999');

      const err = captureError(() => verifier.verify(makeHeaders(), tampered));
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects when the verifierToken is wrong', () => {
      const wrongToken = Buffer.from('a completely different secret').toString('base64');
      const wrongVerifier = new HelcimWebhookVerifier(wrongToken);

      const err = captureError(() =>
        wrongVerifier.verify(makeHeaders(), VECTOR.cardTransaction.body),
      );
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects when the webhook-id header differs from the signed id', () => {
      const headers = makeHeaders({ 'webhook-id': 'msg_attacker_000' });

      const err = captureError(() => verifier.verify(headers, VECTOR.cardTransaction.body));
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects when the webhook-timestamp header differs from the signed timestamp', () => {
      const headers = makeHeaders({ 'webhook-timestamp': String(Math.floor(Date.now() / 1000)) });

      const err = captureError(() => verifier.verify(headers, VECTOR.cardTransaction.body));
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects a signature that differs only in its first character', () => {
      const good = VECTOR.cardTransaction.signature.split(',')[1];
      const flipped = (good[0] === 'A' ? 'B' : 'A') + good.slice(1);

      const err = captureError(() =>
        verifier.verify(
          makeHeaders({ 'webhook-signature': `v1,${flipped}` }),
          VECTOR.cardTransaction.body,
        ),
      );
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects a signature that differs only in its last character', () => {
      const good = VECTOR.cardTransaction.signature.split(',')[1];
      const flipped = good.slice(0, -1) + (good.endsWith('=') ? 'A' : '=');

      const err = captureError(() =>
        verifier.verify(
          makeHeaders({ 'webhook-signature': `v1,${flipped}` }),
          VECTOR.cardTransaction.body,
        ),
      );
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects a signature header entry with no comma', () => {
      const err = captureError(() =>
        verifier.verify(makeHeaders({ 'webhook-signature': 'v1' }), VECTOR.cardTransaction.body),
      );
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects a signature header entry with an empty signature', () => {
      const err = captureError(() =>
        verifier.verify(makeHeaders({ 'webhook-signature': 'v1,' }), VECTOR.cardTransaction.body),
      );
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects a garbage signature header', () => {
      const err = captureError(() =>
        verifier.verify(
          makeHeaders({ 'webhook-signature': 'not-a-signature' }),
          VECTOR.cardTransaction.body,
        ),
      );
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });
  });

  describe('replay protection', () => {
    it('rejects a webhook older than the default 5-minute maxAge', () => {
      vi.setSystemTime(new Date(VECTOR_TS_MS + DEFAULT_MAX_AGE_MS + 1_000));

      const err = captureError(() => verifier.verify(makeHeaders(), VECTOR.cardTransaction.body));
      expect(err.code).toBe('REPLAY_REJECTED');
      expect(err.message).toMatch(/too old/i);
    });

    it('rejects a webhook older than a custom maxAgeMs', () => {
      vi.setSystemTime(new Date(VECTOR_TS_MS + 2 * 60_000));

      const err = captureError(() =>
        verifier.verify(makeHeaders(), VECTOR.cardTransaction.body, { maxAgeMs: 60_000 }),
      );
      expect(err.code).toBe('REPLAY_REJECTED');
    });

    it('accepts a webhook within a custom maxAgeMs', () => {
      vi.setSystemTime(new Date(VECTOR_TS_MS + 2 * 60_000));

      const result = verifier.verify(makeHeaders(), VECTOR.cardTransaction.body, {
        maxAgeMs: 3 * 60_000,
      });
      expect(result.event.type).toBe('cardTransaction');
    });

    it('rejects a webhook timestamp too far in the future', () => {
      // Set the clock BEFORE the vector timestamp (simulating a future event).
      vi.setSystemTime(new Date(VECTOR_TS_MS - 10 * 60_000));

      const err = captureError(() => verifier.verify(makeHeaders(), VECTOR.cardTransaction.body));
      expect(err.code).toBe('REPLAY_REJECTED');
      expect(err.message).toMatch(/future/i);
    });

    it('accepts a webhook timestamp within the future clock-skew tolerance', () => {
      // 60s ahead is within the default 5-minute tolerance.
      vi.setSystemTime(new Date(VECTOR_TS_MS - 60_000));

      const result = verifier.verify(makeHeaders(), VECTOR.cardTransaction.body);
      expect(result.event.type).toBe('cardTransaction');
    });
  });

  describe('header validation', () => {
    it.each(['webhook-signature', 'webhook-timestamp', 'webhook-id'] as const)(
      'rejects when %s is missing',
      (header) => {
        const headers = makeHeaders();
        delete headers[header];

        const err = captureError(() => verifier.verify(headers, VECTOR.cardTransaction.body));
        expect(err.code).toBe('MISSING_HEADERS');
      },
    );

    it('rejects when all headers are missing', () => {
      const err = captureError(() => verifier.verify({}, VECTOR.cardTransaction.body));
      expect(err.code).toBe('MISSING_HEADERS');
    });

    it('rejects when a header is an empty string', () => {
      const err = captureError(() =>
        verifier.verify(makeHeaders({ 'webhook-signature': '' }), VECTOR.cardTransaction.body),
      );
      expect(err.code).toBe('MISSING_HEADERS');
    });
  });

  describe('timestamp validation', () => {
    it('rejects a non-numeric timestamp', () => {
      const err = captureError(() =>
        verifier.verify(
          makeHeaders({ 'webhook-timestamp': 'not-a-number' }),
          VECTOR.cardTransaction.body,
        ),
      );
      expect(err.code).toBe('INVALID_TIMESTAMP');
    });

    it('rejects a whitespace-only timestamp', () => {
      const err = captureError(() =>
        verifier.verify(makeHeaders({ 'webhook-timestamp': '   ' }), VECTOR.cardTransaction.body),
      );
      expect(err.code).toBe('INVALID_TIMESTAMP');
    });
  });

  describe('body validation', () => {
    it('rejects a non-JSON body', () => {
      const body = 'this is definitely not json';

      const err = captureError(() =>
        verifier.verify(makeHeaders({ 'webhook-signature': sign(body) }), body),
      );
      expect(err.code).toBe('INVALID_JSON');
    });

    it('rejects a JSON body missing the type field', () => {
      const body = '{"foo":"bar"}';

      const err = captureError(() =>
        verifier.verify(makeHeaders({ 'webhook-signature': sign(body) }), body),
      );
      expect(err.code).toBe('INVALID_EVENT');
    });

    it('rejects a JSON array body', () => {
      const body = '[1,2,3]';

      const err = captureError(() =>
        verifier.verify(makeHeaders({ 'webhook-signature': sign(body) }), body),
      );
      expect(err.code).toBe('INVALID_EVENT');
    });

    it('rejects a JSON null body', () => {
      const body = 'null';

      const err = captureError(() =>
        verifier.verify(makeHeaders({ 'webhook-signature': sign(body) }), body),
      );
      expect(err.code).toBe('INVALID_EVENT');
    });
  });

  describe('multi-version signature headers', () => {
    it('matches the correct v1 signature when a v2 entry is also present', () => {
      const wrongV2 = sign(VECTOR.cardTransaction.body, {
        version: 'v2',
        token: Buffer.from('wrong').toString('base64'),
      });
      const headers = makeHeaders({
        'webhook-signature': `${wrongV2} ${VECTOR.cardTransaction.signature}`,
      });

      const result = verifier.verify(headers, VECTOR.cardTransaction.body);
      expect(result.matchedVersion).toBe('v1');
    });

    it('matches the correct v2 signature when a v1 entry is also present', () => {
      const correctV2 = sign(VECTOR.cardTransaction.body, { version: 'v2' });
      const wrongV1 = sign(VECTOR.cardTransaction.body, {
        token: Buffer.from('wrong').toString('base64'),
      });
      const headers = makeHeaders({ 'webhook-signature': `${wrongV1} ${correctV2}` });

      const result = verifier.verify(headers, VECTOR.cardTransaction.body);
      expect(result.matchedVersion).toBe('v2');
    });

    it('matches a v2-only header', () => {
      const headers = makeHeaders({
        'webhook-signature': sign(VECTOR.cardTransaction.body, { version: 'v2' }),
      });

      const result = verifier.verify(headers, VECTOR.cardTransaction.body);
      expect(result.matchedVersion).toBe('v2');
    });

    it('tolerates irregular whitespace between signature entries', () => {
      const correctV2 = sign(VECTOR.cardTransaction.body, { version: 'v2' });
      const wrongV1 = sign(VECTOR.cardTransaction.body, {
        token: Buffer.from('wrong').toString('base64'),
      });
      const headers = makeHeaders({ 'webhook-signature': `  ${wrongV1}   ${correctV2}  ` });

      const result = verifier.verify(headers, VECTOR.cardTransaction.body);
      expect(result.matchedVersion).toBe('v2');
    });

    it('rejects when no version matches', () => {
      const wrongV1 = sign(VECTOR.cardTransaction.body, {
        token: Buffer.from('wrong').toString('base64'),
      });
      const wrongV2 = sign(VECTOR.cardTransaction.body, {
        version: 'v2',
        token: Buffer.from('also wrong').toString('base64'),
      });
      const headers = makeHeaders({ 'webhook-signature': `${wrongV1} ${wrongV2}` });

      const err = captureError(() => verifier.verify(headers, VECTOR.cardTransaction.body));
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });
  });

  describe('constant-time comparison', () => {
    // True timing analysis is not feasible in unit tests; these verify the
    // comparison is correct for equal-length and different-length inputs,
    // which is what a timingSafeEqual-based comparison must guarantee.
    it('accepts the exact expected signature', () => {
      const result = verifier.verify(makeHeaders(), VECTOR.cardTransaction.body);
      expect(result.matchedVersion).toBe('v1');
    });

    it('rejects a same-length signature with different content', () => {
      const good = VECTOR.cardTransaction.signature.split(',')[1];
      const middle = good.slice(0, 10) + (good[10] === 'A' ? 'B' : 'A') + good.slice(11);

      const err = captureError(() =>
        verifier.verify(
          makeHeaders({ 'webhook-signature': `v1,${middle}` }),
          VECTOR.cardTransaction.body,
        ),
      );
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });

    it('rejects a different-length signature', () => {
      const err = captureError(() =>
        verifier.verify(
          makeHeaders({ 'webhook-signature': 'v1,abc' }),
          VECTOR.cardTransaction.body,
        ),
      );
      expect(err.code).toBe('SIGNATURE_MISMATCH');
    });
  });

  describe('constructor', () => {
    it('throws when verifierToken is empty', () => {
      expect(() => new HelcimWebhookVerifier('')).toThrow(/verifierToken is required/);
    });
  });
});
