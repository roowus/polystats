/**
 * Query-layer HTTP primitives.
 *
 * The TanStack Query layer owns retries and cancellation, so the fetchers it
 * calls must (a) never retry themselves and (b) throw an error that carries the
 * HTTP status and any `Retry-After` hint, so the QueryClient's retry policy can
 * decide what to do. `fetchWithRetry` in `src/lib/polytrack.ts` stays the
 * transport for the imperative paths (the streaming user scan); here we use a
 * single-attempt request and let the cache layer retry.
 */

/** A non-OK HTTP response, carrying the status and any `Retry-After` hint. */
export class ApiError extends Error {
  readonly status: number;
  /** Milliseconds to wait before retrying, from `Retry-After`; null when absent. */
  readonly retryAfterMs: number | null;

  constructor(status: number, label = 'Request', retryAfterMs: number | null = null) {
    super(`${label} failed: ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Parse a `Retry-After` header (seconds or HTTP date) into milliseconds. */
export function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return null;
}

/** True for an aborted request — never retried, never treated as a failure. */
export function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'AbortError';
  }
  return error instanceof Error && error.name === 'AbortError';
}

/** The HTTP status carried by an error, if any (duck-typed). */
export function getStatus(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number') return status;
  }
  return undefined;
}

/** The `Retry-After` hint carried by an error, if any (duck-typed). */
export function getRetryAfterMs(error: unknown): number | null {
  if (error && typeof error === 'object' && 'retryAfterMs' in error) {
    const value = (error as { retryAfterMs?: unknown }).retryAfterMs;
    if (typeof value === 'number') return value;
  }
  return null;
}

/**
 * Single-attempt `fetch` that throws `ApiError` on a non-OK response.
 *
 * Cancellation is honoured: an aborted `init.signal` rejects with an
 * `AbortError`, which the retry policy ignores.
 */
export async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      'Request',
      parseRetryAfter(response.headers.get('Retry-After'))
    );
  }
  return (await response.json()) as T;
}
