import { timingSafeEqual, createHmac } from 'node:crypto';

/** A webhook event we recognize. Helcim's documented event types. */
export type HelcimWebhookEventType = 'cardTransaction' | 'terminalCancel';

/** A webhook event payload that includes the event `type`. */
export interface HelcimWebhookEvent<T = unknown> {
  /** The unique ID of the event (also sent as `webhook-id`). */
  id?: string;
  type: HelcimWebhookEventType;
  data?: T;
  [key: string]: unknown;
}

export interface VerifiedWebhook<T = unknown> {
  /** The verified webhook event object. */
  event: HelcimWebhookEvent<T>;
  /** The `webhook-id` header. */
  id: string;
  /** The `webhook-timestamp` header (unix seconds). */
  timestamp: number;
  /** The signature version that matched (e.g. 'v1'). */
  matchedVersion: string;
  /** The raw body string that was verified. */
  rawBody: string;
}

export interface WebhookHeaders {
  /** Space-delimited list of `version,signature` pairs. */
  'webhook-signature': string;
  /** Unix timestamp (seconds) when the event was signed. */
  'webhook-timestamp': string;
  /** Unique event ID. */
  'webhook-id': string;
}

export interface VerifyOptions {
  /**
   * Maximum age (ms) of an event before it is rejected as stale.
   * Replay protection: events older than this are refused.
   * Default: 5 minutes.
   */
  maxAgeMs?: number;
  /**
   * The verifierToken from your Helcim webhook settings. This is the
   * base64-encoded value that Helcim provides (do NOT base64-encode it
   * yourself; the verifier decodes it internally, per Helcim's spec).
   */
  verifierToken: string;
}

/**
 * Verifies a Helcim webhook signature using Helcim's official HMAC-SHA256
 * scheme. Per the Helcim spec the signed content is:
 *
 *   signedContent = `${webhook_id}.${webhook_timestamp}.${body}`
 *
 * and the HMAC key is the BASE64-DECODED verifierToken. The resulting
 * HMAC-SHA256 digest, base64-encoded, is compared (in constant time)
 * against each signature in the `webhook-signature` header.
 */
export class HelcimWebhookVerifier {
  private readonly verifierToken: string;

  constructor(verifierToken: string) {
    if (!verifierToken || verifierToken.length === 0) {
      throw new Error(
        'verifierToken is required. Find it in your Helcim account under Integrations → Webhooks.',
      );
    }
    this.verifierToken = verifierToken;
  }

  /**
   * Verifies a webhook. Throws on any failure (signature mismatch, stale
   * timestamp, malformed headers). Returns the typed verified event on
   * success.
   */
  verify(
    headers: Record<string, string | string[] | undefined>,
    body: string | Buffer,
    opts?: VerifyOptions,
  ): VerifiedWebhook {
    const { webhookSignature, webhookTimestamp, webhookId } = this.extractHeaders(headers);
    const rawBody = Buffer.isBuffer(body) ? body.toString('utf8') : body;

    const timestamp = this.parseTimestamp(webhookTimestamp);

    // Replay / staleness protection.
    const maxAge = opts?.maxAgeMs ?? 5 * 60 * 1000;
    const ageMs = Date.now() - timestamp * 1000;
    if (ageMs > maxAge) {
      throw new HelcimWebhookError(
        `Webhook is too old (age ${Math.round(ageMs / 1000)}s > max ${Math.round(maxAge / 1000)}s). Rejecting to prevent replay.`,
        'REPLAY_REJECTED',
      );
    }
    // Reject timestamps too far in the future (clock-skew tolerance = maxAge).
    // A future timestamp would otherwise pass the age check above.
    if (ageMs < -maxAge) {
      throw new HelcimWebhookError(
        `Webhook timestamp is too far in the future (${Math.round(-ageMs / 1000)}s ahead of now). Rejecting to prevent replay.`,
        'REPLAY_REJECTED',
      );
    }

    const matched = this.verifySignature(webhookSignature, webhookId, timestamp, rawBody);
    if (!matched) {
      throw new HelcimWebhookError(
        'Webhook signature does not match any signature in the header. The event may be forged or the verifierToken is wrong.',
        'SIGNATURE_MISMATCH',
      );
    }

    // Parse and type-check the event.
    const event = this.parseEvent(rawBody);

    return { event, id: webhookId, timestamp, matchedVersion: matched, rawBody };
  }

  private extractHeaders(headers: Record<string, string | string[] | undefined>): {
    webhookSignature: string;
    webhookTimestamp: string;
    webhookId: string;
  } {
    const sig = this.getHeader(headers, 'webhook-signature');
    const ts = this.getHeader(headers, 'webhook-timestamp');
    const id = this.getHeader(headers, 'webhook-id');
    if (!sig || !ts || !id) {
      throw new HelcimWebhookError(
        'Missing required webhook headers (webhook-signature, webhook-timestamp, webhook-id).',
        'MISSING_HEADERS',
      );
    }
    return { webhookSignature: sig, webhookTimestamp: ts, webhookId: id };
  }

  private getHeader(
    headers: Record<string, string | string[] | undefined>,
    name: string,
  ): string | undefined {
    const v = headers[name] ?? headers[name.toLowerCase()];
    if (Array.isArray(v)) return v[0];
    return v;
  }

  private parseTimestamp(raw: string): number {
    const ts = Number.parseInt(raw, 10);
    if (Number.isNaN(ts)) {
      throw new HelcimWebhookError(`Invalid webhook-timestamp: ${raw}`, 'INVALID_TIMESTAMP');
    }
    return ts;
  }

  /**
   * Verifies the signature. The header is a space-delimited list of
   * `version,base64sig` entries. We compute the expected signature for each
   * version present and return the version that matches, or null.
   */
  private verifySignature(
    signatureHeader: string,
    webhookId: string,
    timestamp: number,
    rawBody: string,
  ): string | null {
    const signedContent = `${webhookId}.${timestamp}.${rawBody}`;
    const key = Buffer.from(this.verifierToken, 'base64');
    const expected = createHmac('sha256', key).update(signedContent).digest('base64');

    // Split on whitespace; each token is "version,base64signature".
    const tokens = signatureHeader.trim().split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      const comma = token.indexOf(',');
      if (comma < 0) continue;
      const version = token.slice(0, comma);
      const provided = token.slice(comma + 1);
      if (constantTimeEqual(expected, provided)) {
        return version;
      }
    }
    return null;
  }

  private parseEvent(rawBody: string): HelcimWebhookEvent {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      throw new HelcimWebhookError('Webhook body is not valid JSON.', 'INVALID_JSON');
    }
    if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) {
      throw new HelcimWebhookError(
        'Webhook body is missing the required "type" field.',
        'INVALID_EVENT',
      );
    }
    return parsed as HelcimWebhookEvent;
  }
}

/** Constant-time string comparison. */
function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export class HelcimWebhookError extends Error {
  readonly code:
    | 'MISSING_HEADERS'
    | 'INVALID_TIMESTAMP'
    | 'REPLAY_REJECTED'
    | 'SIGNATURE_MISMATCH'
    | 'INVALID_JSON'
    | 'INVALID_EVENT';

  constructor(message: string, code: HelcimWebhookError['code']) {
    super(message);
    this.name = 'HelcimWebhookError';
    this.code = code;
  }
}
