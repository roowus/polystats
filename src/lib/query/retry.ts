/**
 * The QueryClient retry policy — one place, shared by every query.
 *
 * Rules:
 *  - Aborted requests are never retried (the user navigated away).
 *  - 4xx (except 429) are never retried — a bad request stays bad.
 *  - 429 and 5xx are retried a bounded number of times.
 *  - Network errors (no status) are retried a bounded number of times.
 *
 * The delay honours a `Retry-After` hint when the error carries one
 * (`ApiError.retryAfterMs`), otherwise it backs off exponentially, capped so a
 * rate-limited client cannot be told to wait unboundedly.
 */
import { getRetryAfterMs, getStatus, isAbortError } from './http';

/** Max retries for a retryable failure (429 / 5xx / network). */
export const MAX_RETRIES = 3;
/** Base backoff for exponential retry, in milliseconds. */
export const BASE_DELAY_MS = 300;
/** Upper bound on any single backoff wait, in milliseconds. */
export const MAX_DELAY_MS = 8_000;

/** Whether a failed query should be retried, given how many times it already has. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isAbortError(error)) return false;
  const status = getStatus(error);
  if (status === undefined) return failureCount < MAX_RETRIES; // network error
  if (status === 429) return failureCount < MAX_RETRIES;
  if (status >= 500) return failureCount < MAX_RETRIES;
  return false; // any other 4xx
}

/** Milliseconds to wait before retry number `attemptIndex` (0-based). */
export function retryDelay(attemptIndex: number, error: unknown): number {
  const retryAfter = getRetryAfterMs(error);
  if (retryAfter !== null) return Math.min(retryAfter, MAX_DELAY_MS);
  return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attemptIndex);
}
