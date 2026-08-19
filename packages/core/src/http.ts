import {
  HelcimApiError,
  HelcimBusinessError,
  HelcimConfigError,
  HelcimNetworkError,
  HelcimParseError,
  HelcimRateLimitError,
  formatHelcimError,
  statusToErrorCode,
} from './errors.js';
import type { HelcimErrorCode } from './errors.js';
import { maskToken, redact } from './redact.js';

/** Helcim API base URLs. */
export const HELCIM_BASE_URL = 'https://api.helcim.com/v2';
export const HELCIM_TEST_BASE_URL = 'https://api.helcim.test/v2';

export interface HelcimClientConfig {
  /** The Helcim API token (from an API Access Configuration). */
  apiToken: string;
  /** Base URL override (defaults to production). */
  baseUrl?: string;
  /** Number of times to retry on 429/5xx. Default 2. */
  maxRetries?: number;
  /** Request timeout in ms. Default 15_000. */
  timeoutMs?: number;
  /** Enable verbose (redacted) request/response logging. Default false. */
  debug?: boolean;
  /** Logger sink (defaults to console). */
  logger?: { info: (msg: string) => void; warn: (msg: string) => void };
  /**
   * Enable write operations. In v1 there are no write methods, so this is
   * accepted for forward-compatibility only and always treated as read-only.
   */
  writesEnabled?: boolean;
}

/** Rate-limit info surfaced from Helcim response headers. */
export interface RateLimitInfo {
  minuteRemaining?: number;
  hourRemaining?: number;
}

export interface RequestOptions {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  query?: object;
  body?: unknown;
  /** Send an idempotency-key header (required for Payment API writes). */
  idempotencyKey?: string;
  /** Throw HelcimBusinessError when body contains errors despite HTTP 200. */
  strictSuccess?: boolean;
}

export interface HelcimResponse<T> {
  data: T;
  status: number;
  headers: Record<string, string>;
  rateLimit: RateLimitInfo;
}

/** Serializes query params, dropping undefined values. */
export function toQueryString(query?: object): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export class HelcimHttpClient {
  readonly baseUrl: string;
  private readonly apiToken: string;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;
  private readonly debug: boolean;
  private readonly logger: { info: (msg: string) => void; warn: (msg: string) => void };

  constructor(config: HelcimClientConfig) {
    if (!config.apiToken || config.apiToken.length === 0) {
      throw new HelcimConfigError(
        'HELCIM_API_TOKEN is required. Create an API Access Configuration in your Helcim dashboard and set HELCIM_API_TOKEN in your environment.',
        { code: 'INVALID_CONFIG' },
      );
    }
    this.apiToken = config.apiToken;
    this.baseUrl = (config.baseUrl ?? HELCIM_BASE_URL).replace(/\/+$/, '');
    this.maxRetries = config.maxRetries ?? 2;
    this.timeoutMs = config.timeoutMs ?? 15_000;
    this.debug = config.debug ?? false;
    this.logger = config.logger ?? {
      info: (m) => console.info(`[helcim] ${m}`),
      warn: (m) => console.warn(`[helcim] ${m}`),
    };
  }

  /** The redacted token (last 4 chars only) for diagnostics. */
  get tokenSuffix(): string {
    return maskToken(this.apiToken);
  }

  async request<T>(opts: RequestOptions): Promise<HelcimResponse<T>> {
    const { method, path, query } = opts;
    const url = `${this.baseUrl}${path}${toQueryString(query)}`;

    let attempt = 0;
    while (true) {
      attempt++;
      try {
        const res = await this.rawRequest(method, url, opts);
        return await this.decodeResponse<T>(res, opts, url);
      } catch (err) {
        if (err instanceof HelcimRateLimitError && attempt <= this.maxRetries) {
          const wait = err.retryAfterSeconds ?? 1;
          this.logger.warn(
            `[helcim] rate limited on ${method} ${path}, retry ${attempt}/${this.maxRetries} after ${wait}s`,
          );
          await sleep(wait * 1000);
          continue;
        }
        if (err instanceof HelcimNetworkError && attempt <= this.maxRetries) {
          this.logger.warn(
            `[helcim] network error on ${method} ${path}, retry ${attempt}/${this.maxRetries}`,
          );
          await sleep(500 * attempt);
          continue;
        }
        throw err;
      }
    }
  }

  private async rawRequest(method: string, url: string, opts: RequestOptions): Promise<Response> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-token': this.apiToken,
      'user-agent': 'helcim-mcp/0.1.0',
    };
    if (opts.idempotencyKey) {
      headers['idempotency-key'] = opts.idempotencyKey;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    if (this.debug) {
      this.logger.info(`[helcim] ${method} ${redact(url)}`);
    }

    try {
      const res = await fetch(url, {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: controller.signal,
      });
      return res;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new HelcimNetworkError(`Helcim API request timed out after ${this.timeoutMs}ms`, {
          code: 'TIMEOUT',
          request: { method, url },
          cause: err,
        });
      }
      throw new HelcimNetworkError(`Helcim API network error: ${(err as Error).message}`, {
        code: 'NETWORK',
        request: { method, url },
        cause: err,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async decodeResponse<T>(
    res: Response,
    opts: RequestOptions,
    url: string,
  ): Promise<HelcimResponse<T>> {
    const rawBody = await this.safeText(res);
    const headers = this.extractHeaders(res.headers);
    const rateLimit: RateLimitInfo = {
      minuteRemaining: headerInt(headers['minute-limit-remaining']),
      hourRemaining: headerInt(headers['hour-limit-remaining']),
    };

    // Parse JSON if the body looks like JSON.
    let parsed: unknown = null;
    if (rawBody.trim().length > 0) {
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        // Non-JSON body (e.g. empty or HTML). Handle below.
      }
    }

    // 429 → rate limit error with retry guidance.
    if (res.status === 429) {
      const retryAfter = headerInt(headers['retry-after']);
      throw new HelcimRateLimitError(
        `Helcim rate limit exceeded (HTTP 429). minute-limit-remaining=${rateLimit.minuteRemaining ?? '?'}, hour-limit-remaining=${rateLimit.hourRemaining ?? '?'}`,
        {
          code: 'TOO_MANY_REQUESTS',
          status: res.status,
          errors: this.extractErrors(parsed),
          rawBody: redact(rawBody),
          request: { method: opts.method, url },
          responseHeaders: headers,
          retryAfterSeconds: retryAfter,
        },
      );
    }

    // Non-2xx → API error.
    if (res.status < 200 || res.status >= 300) {
      const code: HelcimErrorCode = statusToErrorCode(res.status);
      throw new HelcimApiError(formatHelcimError(parsed, res.status), {
        code,
        status: res.status,
        errors: this.extractErrors(parsed),
        rawBody: redact(rawBody),
        request: { method: opts.method, url },
        responseHeaders: headers,
      });
    }

    // HTTP 200 but body has errors → Helcim explicitly says NOT to treat
    // 200 as success. Surface it when strictSuccess is enabled.
    if (opts.strictSuccess && parsed && typeof parsed === 'object' && 'errors' in parsed) {
      const code: HelcimErrorCode = 'BAD_REQUEST';
      throw new HelcimBusinessError(formatHelcimError(parsed, res.status), {
        code,
        status: res.status,
        errors: this.extractErrors(parsed),
        rawBody: redact(rawBody),
        request: { method: opts.method, url },
        responseHeaders: headers,
      });
    }

    if (rawBody.trim().length === 0) {
      // 204 No Content and friends.
      return { data: undefined as unknown as T, status: res.status, headers, rateLimit };
    }

    if (parsed === null) {
      throw new HelcimParseError(
        `Helcim API returned a non-JSON response for ${opts.method} ${url}: ${redact(rawBody.slice(0, 200))}`,
        {
          code: 'PARSE',
          status: res.status,
          rawBody: redact(rawBody),
          request: { method: opts.method, url },
          responseHeaders: headers,
        },
      );
    }

    return { data: parsed as T, status: res.status, headers, rateLimit };
  }

  private extractErrors(parsed: unknown): string[] | undefined {
    if (parsed && typeof parsed === 'object' && 'errors' in parsed) {
      const e = (parsed as { errors: unknown }).errors;
      if (typeof e === 'string') return [e];
      if (Array.isArray(e)) return e.filter((x): x is string => typeof x === 'string');
      if (e && typeof e === 'object') {
        return Object.entries(e as Record<string, unknown>).map(
          ([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`,
        );
      }
    }
    return undefined;
  }

  private extractHeaders(h: Headers): Record<string, string> {
    const out: Record<string, string> = {};
    h.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }

  private async safeText(res: Response): Promise<string> {
    try {
      return await res.text();
    } catch (err) {
      throw new HelcimNetworkError(
        `Failed to read Helcim response body: ${(err as Error).message}`,
        {
          code: 'NETWORK',
          cause: err,
        },
      );
    }
  }
}

function headerInt(v: string | undefined): number | undefined {
  if (v === undefined) return undefined;
  const n = Number.parseInt(v, 10);
  return Number.isNaN(n) ? undefined : n;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
