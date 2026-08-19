import type { HelcimErrorResponse, HelcimErrors } from './types.js';

/**
 * Typed, normalized errors for the Helcim API client.
 *
 * Every error preserves the original Helcim error information (`errors`
 * field + raw body) while exposing a typed, machine-readable surface so
 * callers (and MCP tools) can handle failures reliably.
 */

export type HelcimErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'CONFLICT'
  | 'TOO_MANY_REQUESTS'
  | 'INTERNAL'
  | 'SERVICE_UNAVAILABLE'
  | 'NETWORK'
  | 'TIMEOUT'
  | 'PARSE'
  | 'INVALID_CONFIG'
  | 'SAFETY_BLOCKED';

/** Maps the documented Helcim HTTP status codes to normalized error codes. */
export function statusToErrorCode(status: number): HelcimErrorCode {
  switch (status) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 405:
      return 'METHOD_NOT_ALLOWED';
    case 409:
      return 'CONFLICT';
    case 429:
      return 'TOO_MANY_REQUESTS';
    case 500:
      return 'INTERNAL';
    case 522:
      return 'SERVICE_UNAVAILABLE';
    default:
      if (status >= 500) return 'INTERNAL';
      return 'BAD_REQUEST';
  }
}

/** Normalizes the varying `errors` shapes Helcim returns into a flat list. */
export function normalizeErrors(errors: HelcimErrors | undefined): string[] {
  if (errors == null) return [];
  if (typeof errors === 'string') return [errors];
  if (Array.isArray(errors)) return errors.filter((e): e is string => typeof e === 'string');
  // Field-keyed map: "cardData[cardNumber]": "Missing required data ..."
  return Object.entries(errors).map(([field, message]) =>
    typeof message === 'string' ? `${field}: ${message}` : field,
  );
}

export interface HelcimErrorOptions {
  code: HelcimErrorCode;
  status?: number;
  /** Original `errors` object from the Helcim response, if any. */
  errors?: HelcimErrors;
  /** The full raw response body (redacted before being placed in message/errors). */
  rawBody?: string;
  /** The request method + path, for context. */
  request?: { method: string; url: string };
  /** Headers returned by Helcim (rate-limit, request-id) - already redacted. */
  responseHeaders?: Record<string, string>;
  cause?: unknown;
}

/** Base class for all Helcim client errors. */
export class HelcimError extends Error {
  readonly code: HelcimErrorCode;
  readonly status?: number;
  /** Normalized list of error messages. */
  readonly messages: string[];
  /** Original `errors` object from Helcim (kept as-is, never secrets). */
  readonly errors?: HelcimErrors;
  /** The raw response body (redacted before storage). */
  readonly rawBody?: string;
  readonly request?: { method: string; url: string };
  readonly responseHeaders?: Record<string, string>;

  constructor(message: string, opts: HelcimErrorOptions) {
    super(message);
    this.name = new.target.name;
    this.code = opts.code;
    this.status = opts.status;
    this.messages = normalizeErrors(opts.errors);
    this.errors = opts.errors;
    this.rawBody = opts.rawBody;
    this.request = opts.request;
    this.responseHeaders = opts.responseHeaders;
    if (opts.cause !== undefined) {
      this.cause = opts.cause as Error;
    }
  }
}

/** A 4xx/5xx response from the Helcim API. `status` is the HTTP status code. */
export class HelcimApiError extends HelcimError {}

/**
 * Raised when the Helcim response indicates the HTTP request "succeeded"
 * (200) but the payload itself reports a financial/processing failure.
 * Helcim explicitly warns NOT to treat HTTP 200 as success; always inspect
 * the response body. This error is thrown when a caller opts into strict
 * checking and the body contains an `errors` field despite a 200.
 */
export class HelcimBusinessError extends HelcimError {}

/** A network-level failure (DNS, connect, aborted). */
export class HelcimNetworkError extends HelcimError {}

/** A rate-limit (429) or concurrency-cap response with retry guidance. */
export class HelcimRateLimitError extends HelcimError {
  /** Retry-After seconds if Helcim provided one. */
  readonly retryAfterSeconds?: number;

  constructor(message: string, opts: HelcimErrorOptions & { retryAfterSeconds?: number }) {
    super(message, opts);
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

/** A malformed/unparseable response body. */
export class HelcimParseError extends HelcimError {}

/** Invalid client configuration (missing token, bad base URL). */
export class HelcimConfigError extends HelcimError {}

/**
 * Raised when a write operation is attempted but writes are disabled.
 * This is the safety gate that keeps the MCP server read-only by default.
 */
export class HelcimSafetyError extends HelcimError {}

/** Builds a human-readable message from a Helcim error response. */
export function formatHelcimError(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'errors' in body) {
    const errs = normalizeErrors((body as HelcimErrorResponse).errors);
    if (errs.length > 0) return errs.join('; ');
  }
  return `Helcim API error (HTTP ${status})`;
}
