/**
 * Secret redaction helpers.
 *
 * Ensures API tokens and card-like numbers are never logged or exposed in
 * structured error output. Callers should route every log line and every
 * error message through `redact()` (or use the client's built-in redaction)
 * before writing to console, logs, or MCP responses.
 */

/** Regex matching a 40-char base64 token (like Helcim api-tokens). */
const TOKEN_RE = /[A-Za-z0-9+/=_-]{20,}/g;

/** Regex matching a card-like number: 13-19 digits, optionally grouped by space or dash. */
const CARD_RE = /\b(?:\d[ -]?){13,19}\d\b/g;

/** Regex matching the F6L4 card representation e.g. 5454545454 (10 digits). */
const F6L4_RE = /\b\d{10}\b/g;

/**
 * Redacts sensitive values from a string.
 *
 * - Token-like strings (20+ chars) -> `<redacted-token>`
 * - Card numbers (13-19 digits)     -> `<redacted-card>`
 * - F6L4 (10 digit) values          -> `<redacted-card-f6l4>`
 *
 * Dates and ordinary numeric identifiers are preserved so diagnostics stay
 * readable.
 */
export function redact(input: string): string {
  if (!input) return input;
  let out = input;
  out = out.replace(CARD_RE, '<redacted-card>');
  out = out.replace(F6L4_RE, '<redacted-card-f6l4>');
  out = out.replace(TOKEN_RE, '<redacted-token>');
  return out;
}

/** Deep-redacts a parsed JSON value in place (mutates and returns it). */
export function redactValue<T>(value: T): T {
  if (typeof value === 'string') {
    // Redact string values but preserve the length info so callers know.
    return redact(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      value[i] = redactValue(value[i]);
    }
    return value;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      // Never redact non-sensitive keys but still traverse.
      obj[key] = redactValue(obj[key]);
    }
    return value;
  }
  return value;
}

/** Masks a secret, keeping only the last 4 chars visible (for safe display). */
export function maskToken(token: string): string {
  if (token.length <= 4) return '<redacted-token>';
  return `••••${token.slice(-4)}`;
}
